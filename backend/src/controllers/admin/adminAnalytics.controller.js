import prisma from '../../config/prisma.js';

/**
 * GET ADMIN ANALYTICS & BUSINESS INTELLIGENCE
 */
export const getAnalyticsDashboard = async (req, res) => {
  try {
    const [
      orders,
      categories,
      profiles,
      products,
      suppliers
    ] = await Promise.all([
      prisma.order.findMany({
        select: {
          id: true,
          totalAmount: true,
          orderStatus: true,
          paymentStatus: true,
          paymentMethod: true,
          createdAt: true
        },
        orderBy: { createdAt: 'asc' }
      }),
      prisma.category.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          _count: { select: { products: true } }
        }
      }),
      prisma.profile.findMany({
        select: { id: true, role: true, createdAt: true }
      }),
      prisma.product.findMany({
        select: { id: true, categorySlug: true, stock: true }
      }),
      prisma.profile.findMany({
        where: { role: 'SUPPLIER' },
        select: {
          id: true,
          storeName: true,
          fullName: true,
          tier: true,
          rating: true,
          avatarUrl: true
        },
        orderBy: { rating: 'desc' },
        take: 5
      })
    ]);

    // 1. GMV & Orders KPIs
    const totalOrders = orders.length;
    const deliveredOrders = orders.filter(o => o.orderStatus === 'DELIVERED').length;
    const paidOrders = orders.filter(o => o.paymentStatus === 'PAID');
    const totalGMV = Number(orders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0).toFixed(2));
    const paidGMV = Number(paidOrders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0).toFixed(2));
    const averageOrderValue = totalOrders > 0 ? Number((totalGMV / totalOrders).toFixed(2)) : 0;
    const fulfillmentRate = totalOrders > 0 ? Number(((deliveredOrders / totalOrders) * 100).toFixed(1)) : 0;

    // 2. Order Pipeline Status Breakdown
    const statusCounts = {
      ORDERED: 0,
      CONFIRMED: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0
    };
    const STATUS_PIPELINE_MAP = {
      ORDERED: 'ORDERED',
      PENDING: 'ORDERED',
      CONFIRMED: 'CONFIRMED',
      PROCESSING: 'CONFIRMED',
      PACKED: 'CONFIRMED',
      READY_TO_SHIP: 'CONFIRMED',
      SHIPPED: 'SHIPPED',
      OUT_FOR_DELIVERY: 'SHIPPED',
      IN_TRANSIT: 'SHIPPED',
      DELIVERED: 'DELIVERED',
      CANCELLED: 'CANCELLED',
      RETURNED: 'CANCELLED',
      REFUNDED: 'CANCELLED',
      RTO: 'CANCELLED'
    };
    orders.forEach(o => {
      const st = String(o.orderStatus || '').toUpperCase().trim();
      const bucket = STATUS_PIPELINE_MAP[st] || 'ORDERED';
      statusCounts[bucket]++;
    });

    // 3. User Role Breakdown
    const userRoleCounts = {
      CUSTOMER: profiles.filter(p => p.role === 'CUSTOMER').length,
      DROPSHIPPER: profiles.filter(p => p.role === 'DROPSHIPPER').length,
      SUPPLIER: profiles.filter(p => p.role === 'SUPPLIER').length,
      ADMIN: profiles.filter(p => p.role === 'ADMIN').length
    };

    // 4. Category Performance Breakdown
    const totalCatalogItems = products.length;
    const categoryDistribution = categories
      .map(c => ({
        name: c.name,
        slug: c.slug,
        productCount: c._count.products,
        percentage: totalCatalogItems > 0
          ? Number(((c._count.products / totalCatalogItems) * 100).toFixed(1))
          : 0
      }))
      .sort((a, b) => b.productCount - a.productCount)
      .slice(0, 6);

    // 5. Monthly / Time-series Revenue Trends (trailing 6 calendar months from real DB orders)
    const now = new Date();
    const monthlyBuckets = [];
    const bucketIndexByKey = new Map();
    for (let offset = 5; offset >= 0; offset -= 1) {
      const bucketDate = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${bucketDate.getFullYear()}-${bucketDate.getMonth()}`;
      bucketIndexByKey.set(key, monthlyBuckets.length);
      monthlyBuckets.push({
        month: bucketDate.toLocaleString('en-US', { month: 'short' }),
        orders: 0,
        revenue: 0,
      });
    }

    orders.forEach((o) => {
      const created = o.createdAt ? new Date(o.createdAt) : null;
      if (!created || Number.isNaN(created.getTime())) return;
      const key = `${created.getFullYear()}-${created.getMonth()}`;
      const idx = bucketIndexByKey.get(key);
      if (idx === undefined) return;
      monthlyBuckets[idx].orders += 1;
      if (o.paymentStatus === 'PAID') {
        monthlyBuckets[idx].revenue += Number(o.totalAmount || 0);
      }
    });

    const revenueTrends = monthlyBuckets.map((bucket, idx) => {
      const roundedRevenue = Math.round(bucket.revenue);
      const prevRevenue = idx > 0 ? monthlyBuckets[idx - 1].revenue : 0;
      let growth = '0.0%';
      if (idx > 0 && prevRevenue > 0) {
        const pct = ((bucket.revenue - prevRevenue) / prevRevenue) * 100;
        growth = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
      } else if (idx > 0 && bucket.revenue > 0 && prevRevenue === 0) {
        growth = '+100.0%';
      }
      return {
        month: bucket.month,
        orders: bucket.orders,
        revenue: roundedRevenue,
        growth,
      };
    });

    // 6. Top Suppliers with catalog counts
    const topSuppliers = await Promise.all(
      suppliers.map(async s => {
        const pCount = await prisma.product.count({
          where: {
            OR: [{ supplierId: s.id }, { supplierName: s.storeName || s.fullName }]
          }
        });
        return {
          ...s,
          productCount: pCount
        };
      })
    );

    return res.status(200).json({
      success: true,
      analytics: {
        kpis: {
          grossMerchandiseValue: totalGMV,
          paidGMV,
          totalOrders,
          averageOrderValue,
          totalUsers: profiles.length,
          fulfillmentRate
        },
        statusCounts,
        userRoleCounts,
        categoryDistribution,
        revenueTrends,
        topSuppliers
      }
    });
  } catch (error) {
    console.error('Error fetching admin analytics:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch analytics data',
      error: error.message
    });
  }
};
