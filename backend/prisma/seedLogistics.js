import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting Supply Chain Logistics Seeding...');

  // 1. Seed Warehouses
  const warehouses = [
    {
      warehouseCode: 'WH-DELHI-01',
      name: 'North Hub Delhi Fulfillment Center',
      type: 'CENTRAL_HUB',
      contactPerson: 'Vikram Malhotra',
      phone: '+91 98112 34567',
      email: 'northhub.delhi@mshoppy.in',
      addressLine1: 'Plot 18, Okhla Phase III',
      addressLine2: 'Near Modi Mill Flyover',
      city: 'New Delhi',
      state: 'Delhi',
      pincode: '110020',
      maxDailyCapacity: 8000,
    },
    {
      warehouseCode: 'WH-MUMBAI-01',
      name: 'West Hub Bhiwandi Warehouse',
      type: 'REGIONAL_DEPOT',
      contactPerson: 'Suresh Patil',
      phone: '+91 98223 45678',
      email: 'westhub.mumbai@mshoppy.in',
      addressLine1: 'Building B4, Shree Rajlaxmi Commercial Complex',
      addressLine2: 'Agra Road, Bhiwandi',
      city: 'Thane',
      state: 'Maharashtra',
      pincode: '421302',
      maxDailyCapacity: 12000,
    },
    {
      warehouseCode: 'WH-BLR-01',
      name: 'South Hub Bengaluru Logistics Depot',
      type: 'REGIONAL_DEPOT',
      contactPerson: 'Anand Kumar',
      phone: '+91 98334 56789',
      email: 'southhub.blr@mshoppy.in',
      addressLine1: 'Shed 12, Phase 2, Electronic City',
      addressLine2: 'Hosur Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560100',
      maxDailyCapacity: 6000,
    },
  ];

  for (const wh of warehouses) {
    await prisma.logisticsWarehouse.upsert({
      where: { warehouseCode: wh.warehouseCode },
      update: wh,
      create: wh,
    });
  }
  console.log(`✅ Seeded ${warehouses.length} Logistics Warehouses.`);

  // 2. Seed Logistics Partners (Couriers)
  const partners = [
    {
      partnerCode: 'DELHIVERY',
      name: 'Delhivery Surface & Express',
      trackingUrlTemplate: 'https://www.delhivery.com/track/package/{AWB}',
      serviceType: 'SURFACE',
      supportsCod: true,
      supportsReverse: true,
      status: 'ACTIVE',
    },
    {
      partnerCode: 'BLUEDART',
      name: 'BlueDart Express Air Priority',
      trackingUrlTemplate: 'https://www.bluedart.com/tracking?trackNumber={AWB}',
      serviceType: 'AIR',
      supportsCod: true,
      supportsReverse: false,
      status: 'ACTIVE',
    },
    {
      partnerCode: 'SHADOWFAX',
      name: 'Shadowfax Quick Commerce & Surface',
      trackingUrlTemplate: 'https://tracker.shadowfax.in/#/track?awb={AWB}',
      serviceType: 'HYPERLOCAL',
      supportsCod: true,
      supportsReverse: true,
      status: 'ACTIVE',
    },
    {
      partnerCode: 'FLEET_INTERNAL',
      name: 'MShoppy Velocity Internal Fleet',
      trackingUrlTemplate: '/track/{AWB}',
      serviceType: 'HYPERLOCAL',
      supportsCod: true,
      supportsReverse: true,
      status: 'ACTIVE',
    },
  ];

  const createdPartners = [];
  for (const p of partners) {
    const partner = await prisma.logisticsPartner.upsert({
      where: { partnerCode: p.partnerCode },
      update: p,
      create: p,
    });
    createdPartners.push(partner);
  }
  console.log(`✅ Seeded ${partners.length} Logistics Partners.`);

  // 3. Seed Rate Cards (Zone A to Zone E across all active partners)
  const partnerRateSchedules = {
    DELHIVERY: [
      { zone: 'ZONE_A', baseRate: 35.0, incrementalSlabRate: 20.0, codChargeFixed: 30.0, fuelSurchargePercentage: 5.0, expectedSlaDays: 1 },
      { zone: 'ZONE_B', baseRate: 45.0, incrementalSlabRate: 25.0, codChargeFixed: 30.0, fuelSurchargePercentage: 5.0, expectedSlaDays: 2 },
      { zone: 'ZONE_C', baseRate: 55.0, incrementalSlabRate: 30.0, codChargeFixed: 35.0, fuelSurchargePercentage: 6.0, expectedSlaDays: 3 },
      { zone: 'ZONE_D', baseRate: 65.0, incrementalSlabRate: 35.0, codChargeFixed: 35.0, fuelSurchargePercentage: 6.0, expectedSlaDays: 4 },
      { zone: 'ZONE_E', baseRate: 90.0, incrementalSlabRate: 50.0, codChargeFixed: 45.0, fuelSurchargePercentage: 8.0, expectedSlaDays: 6 },
    ],
    BLUEDART: [
      { zone: 'ZONE_A', baseRate: 55.0, incrementalSlabRate: 30.0, codChargeFixed: 40.0, fuelSurchargePercentage: 8.0, expectedSlaDays: 1 },
      { zone: 'ZONE_B', baseRate: 68.0, incrementalSlabRate: 35.0, codChargeFixed: 40.0, fuelSurchargePercentage: 8.0, expectedSlaDays: 1 },
      { zone: 'ZONE_C', baseRate: 85.0, incrementalSlabRate: 45.0, codChargeFixed: 45.0, fuelSurchargePercentage: 10.0, expectedSlaDays: 2 },
      { zone: 'ZONE_D', baseRate: 105.0, incrementalSlabRate: 55.0, codChargeFixed: 50.0, fuelSurchargePercentage: 10.0, expectedSlaDays: 2 },
      { zone: 'ZONE_E', baseRate: 140.0, incrementalSlabRate: 70.0, codChargeFixed: 60.0, fuelSurchargePercentage: 12.0, expectedSlaDays: 3 },
    ],
    SHADOWFAX: [
      { zone: 'ZONE_A', baseRate: 30.0, incrementalSlabRate: 18.0, codChargeFixed: 25.0, fuelSurchargePercentage: 4.0, expectedSlaDays: 1 },
      { zone: 'ZONE_B', baseRate: 42.0, incrementalSlabRate: 22.0, codChargeFixed: 28.0, fuelSurchargePercentage: 5.0, expectedSlaDays: 2 },
      { zone: 'ZONE_C', baseRate: 60.0, incrementalSlabRate: 32.0, codChargeFixed: 32.0, fuelSurchargePercentage: 5.0, expectedSlaDays: 3 },
      { zone: 'ZONE_D', baseRate: 74.0, incrementalSlabRate: 38.0, codChargeFixed: 35.0, fuelSurchargePercentage: 6.0, expectedSlaDays: 5 },
      { zone: 'ZONE_E', baseRate: 110.0, incrementalSlabRate: 55.0, codChargeFixed: 50.0, fuelSurchargePercentage: 8.0, expectedSlaDays: 7 },
    ],
    FLEET_INTERNAL: [
      { zone: 'ZONE_A', baseRate: 25.0, incrementalSlabRate: 12.0, codChargeFixed: 15.0, codChargePercentage: 0.5, fuelSurchargePercentage: 2.0, expectedSlaDays: 1 },
      { zone: 'ZONE_B', baseRate: 38.0, incrementalSlabRate: 20.0, codChargeFixed: 20.0, codChargePercentage: 1.0, fuelSurchargePercentage: 3.0, expectedSlaDays: 2 },
      { zone: 'ZONE_C', baseRate: 52.0, incrementalSlabRate: 26.0, codChargeFixed: 25.0, codChargePercentage: 1.0, fuelSurchargePercentage: 4.0, expectedSlaDays: 3 },
    ],
  };

  let totalRateCardsSeeded = 0;
  for (const partner of createdPartners) {
    const cards = partnerRateSchedules[partner.partnerCode] || [];
    for (const rc of cards) {
      await prisma.logisticsRateCard.upsert({
        where: {
          partnerId_zone: {
            partnerId: partner.id,
            zone: rc.zone,
          },
        },
        update: rc,
        create: {
          partnerId: partner.id,
          ...rc,
        },
      });
      totalRateCardsSeeded += 1;
    }
  }
  console.log(`✅ Seeded ${totalRateCardsSeeded} Zonal Rate Cards across ${createdPartners.length} partners.`);

  // 4. Seed sample Serviceable PIN Codes
  const delhivery = createdPartners.find((p) => p.partnerCode === 'DELHIVERY');
  const samplePincodes = [
    { pincode: '110001', city: 'New Delhi', state: 'Delhi', zone: 'ZONE_A', deliverySlaDays: 1 },
    { pincode: '110020', city: 'New Delhi', state: 'Delhi', zone: 'ZONE_A', deliverySlaDays: 1 },
    { pincode: '201301', city: 'Noida', state: 'Uttar Pradesh', zone: 'ZONE_B', deliverySlaDays: 2 },
    { pincode: '400001', city: 'Mumbai', state: 'Maharashtra', zone: 'ZONE_C', deliverySlaDays: 2 },
    { pincode: '560001', city: 'Bengaluru', state: 'Karnataka', zone: 'ZONE_C', deliverySlaDays: 2 },
    { pincode: '302001', city: 'Jaipur', state: 'Rajasthan', zone: 'ZONE_D', deliverySlaDays: 3 },
    { pincode: '700001', city: 'Kolkata', state: 'West Bengal', zone: 'ZONE_D', deliverySlaDays: 4 },
    { pincode: '781001', city: 'Guwahati', state: 'Assam', zone: 'ZONE_E', deliverySlaDays: 5 },
  ];

  if (delhivery) {
    for (const pin of samplePincodes) {
      await prisma.logisticsServiceablePincode.upsert({
        where: {
          pincode_partnerId: {
            pincode: pin.pincode,
            partnerId: delhivery.id,
          },
        },
        update: pin,
        create: {
          partnerId: delhivery.id,
          ...pin,
        },
      });
    }
    console.log(`✅ Seeded ${samplePincodes.length} Serviceable PIN Codes.`);
  }

  console.log('🎉 Part 1 Logistics Seeding Completed Successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
