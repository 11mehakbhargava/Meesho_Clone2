import { API_V1_BASE } from '../../../config/apiConfig';
import { useState, useEffect } from 'react';
import axios from 'axios';
import { auth } from '../../../utils/firebase';
import { resolveAdminAuthToken } from '../../../utils/authToken';
import { useSelector } from 'react-redux';
import { toast } from 'sonner';
import { confirmAction } from '../../../utils/adminSwal';
import { exportToCsv } from '../../../utils/csvExporter';

import FilterBar from '../../common/FilterBar';
import UserTable from './UserTable';
import EditUserModal from './EditUserModal';

const ROLES = [
  { id: 'ALL', label: 'All Roles' },
  { id: 'CUSTOMER', label: 'CUSTOMER' },
  { id: 'SUPPLIER', label: 'SUPPLIER' },
  { id: 'RESELLER', label: 'RESELLER' },
  { id: 'DROPSHIPPER', label: 'DROPSHIPPER' },
  { id: 'DRIVER', label: 'DRIVER' },
  { id: 'ADMIN', label: 'ADMIN' }
];

/**
 * AdminUsersManagement Component
 * Main coordinator for user management, orchestrating
 * UserFilterBar, UserTable, and EditUserModal.
 */
export default function AdminUsersManagement({ canManage }) {
  const currentUser = useSelector((state) => state.user?.currentUser);
  
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 25;

  // Edit Modal State
  const [editingUser, setEditingUser] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSavingUser, setIsSavingUser] = useState(false);

  // 1. Fetch Users from Backend
  const fetchUsers = async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const token = await resolveAdminAuthToken();
      if (!token) return;

      const params = {};
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (selectedRole !== 'ALL') params.role = selectedRole;

      const response = await axios.get(`${API_V1_BASE}/admin-users`, {
        headers: { Authorization: `Bearer ${token}` },
        params
      });

      if (response.data.success) {
        setUsers(response.data.users || []);
        if (isManual) {
          toast.success("Users Synced", {
            description: "Users list refreshed from database."
          });
        }
      }
    } catch (err) {
      console.error("Fetch Users Error:", err);
      toast.error("Failed to load users", {
        description: err.response?.data?.error || "Could not fetch user list."
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    Promise.resolve().then(() => fetchUsers());
    return auth?.onAuthStateChanged((user) => {
      if (user) fetchUsers();
    });
  }, [selectedRole]);

  useEffect(() => {
    const delayDebounce = setTimeout(() => {
      fetchUsers();
    }, 300);
    return () => clearTimeout(delayDebounce);
  }, [searchTerm]);

  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedUsers = users.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const startItem = users.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(safePage * PAGE_SIZE, users.length);

  // 2. Open Edit User Modal
  const handleOpenEdit = (user) => {
    setEditingUser(user);
    setIsEditModalOpen(true);
  };

  // 3. Save User Profile & Password
  const handleSaveUser = async (formData) => {
    if (!editingUser) return;
    try {
      setIsSavingUser(true);
      const token = await resolveAdminAuthToken();
      if (!token) return;

      const response = await axios.put(
        `${API_V1_BASE}/admin-users/${editingUser.id}`,
        formData,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      if (response.data.success) {
        const updated = response.data.user;
        setUsers((prev) =>
          prev.map((u) => (u.id === editingUser.id ? { ...u, ...updated } : u))
        );
        toast.success("User Updated", {
          description: `Account details for ${updated.fullName || updated.email} have been saved.`
        });
        setIsEditModalOpen(false);
        setEditingUser(null);
      } else {
        toast.error("Failed to update user", {
          description: response.data.error || "Could not save user changes."
        });
      }
    } catch (err) {
      console.error("Save User Error:", err);
      toast.error("Update Failed", {
        description: err.response?.data?.error || "Failed to update user details."
      });
    } finally {
      setIsSavingUser(false);
    }
  };

  // 4. Change User Role
  const handleRoleChange = async (userId, newRole) => {
    try {
      setActionLoadingId(userId);
      const token = await resolveAdminAuthToken();
      if (!token) return;

      const response = await axios.put(
        `${API_V1_BASE}/admin-users/${userId}/role`,
        { role: newRole },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
        );
        toast.success("Role Updated", {
          description: `User role changed to ${newRole}`
        });
      }
    } catch (err) {
      console.error(err);
      toast.error("Role Update Failed", {
        description: err.response?.data?.error || "Failed to change role."
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // 5. Toggle User Active / Deactivate Status
  const handleToggleStatus = async (userId, newStatus, userName) => {
    const actionLabel = newStatus ? 'activate' : 'deactivate';
    const confirmed = await confirmAction({
      title: newStatus ? 'Activate Account' : 'Deactivate Account',
      text: `Are you sure you want to ${actionLabel} account for "${userName}"?`,
      confirmButtonText: newStatus ? 'Activate' : 'Deactivate',
      icon: newStatus ? 'question' : 'warning',
      danger: !newStatus,
    });
    if (!confirmed) return;

    try {
      setActionLoadingId(userId);
      const token = await resolveAdminAuthToken();
      if (!token) return;

      const response = await axios.put(
        `${API_V1_BASE}/admin-users/${userId}/status`,
        { isActive: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, isActive: newStatus } : u))
        );
        toast.success(newStatus ? "Account Activated" : "Account Deactivated", {
          description: `User "${userName}" has been ${newStatus ? 'activated' : 'deactivated'}.`
        });
      } else {
        toast.error("Status Update Failed", {
          description: response.data.error || "Failed to update user status."
        });
      }
    } catch (err) {
      console.error("Toggle Status Error:", err);
      toast.error("Action Failed", {
        description: err.response?.data?.error || `Could not ${actionLabel} user account.`
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // 6. Delete User
  const handleDeleteUser = async (userId, userName) => {
    const confirmed = await confirmAction({
      title: 'Delete User',
      text: `Are you sure you want to delete user "${userName}"?`,
      confirmButtonText: 'Delete',
      danger: true,
    });
    if (!confirmed) return;

    try {
      setActionLoadingId(userId);
      const token = await resolveAdminAuthToken();
      if (!token) return;

      const response = await axios.delete(
        `${API_V1_BASE}/admin-users/${userId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setUsers((prev) => prev.filter((u) => u.id !== userId));
        toast.success("User Deleted", {
          description: `${userName} has been removed from system.`
        });
      }
    } catch (err) {
      console.error(err);
      toast.error("Delete Failed", {
        description: err.response?.data?.error || "Failed to delete user."
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // ── 5. EXPORT USERS TO CSV ──────────────────────────────────────────
  const handleExportUsers = () => {
    exportToCsv({
      data: users,
      filename: `users_directory_${selectedRole.toLowerCase()}`,
      columns: [
        { key: 'id', label: 'User ID' },
        { key: 'fullName', label: 'Full Name' },
        { key: 'email', label: 'Email Address' },
        { key: 'phone', label: 'Phone Number' },
        { key: 'role', label: 'Role' },
        { key: 'isActive', label: 'Status', formatter: (val) => (val !== false ? 'ACTIVE' : 'BLOCKED') },
        { key: '_count.orders', label: 'Total Orders Placed' },
        { key: 'createdAt', label: 'Joined Date', formatter: (val) => val ? new Date(val).toLocaleDateString('en-IN') : '—' }
      ]
    });
  };

  return (
    <div className="space-y-6 mt-4">
      {/* ── COMMON SEARCH & ROLE FILTER BAR ─────────────────── */}
      <FilterBar
        tabs={ROLES}
        activeTab={selectedRole}
        onTabChange={(val) => {
          setSelectedRole(val);
          setCurrentPage(1);
        }}
        totalCount={users.length}
        countLabel="Users"
        onRefresh={() => fetchUsers(true)}
        refreshing={refreshing}
        searchPlaceholder="Search by name, email, or phone..."
        searchValue={searchTerm}
        onSearchChange={(val) => {
          setSearchTerm(val);
          setCurrentPage(1);
        }}
        onExport={handleExportUsers}
        exportLabel="Export Users"
      />

      {/* ── USERS DATA TABLE ─────────────────────────────────── */}
      <UserTable
        users={paginatedUsers}
        loading={loading}
        currentAdminId={currentUser?.id}
        actionLoadingId={actionLoadingId}
        canManage={canManage}
        onRoleChange={handleRoleChange}
        onDeleteUser={handleDeleteUser}
        onEditUser={handleOpenEdit}
        onToggleStatus={handleToggleStatus}
      />

      {!loading && users.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3 rounded-xl border border-gray-100 shadow-xs text-xs text-gray-600">
          <span>
            Showing <strong className="text-gray-900">{startItem}–{endItem}</strong> of{' '}
            <strong className="text-gray-900">{users.length}</strong> users
          </span>
          <div className="flex items-center gap-2">
            <span className="text-gray-500 mr-1">
              Page <strong className="text-gray-900">{safePage}</strong> of{' '}
              <strong className="text-gray-900">{totalPages}</strong>
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
              disabled={safePage <= 1}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
              disabled={safePage >= totalPages}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ── EDIT USER MODAL (NAME, EMAIL, PHONE, ROLE, PASSWORD, STATUS) */}
      <EditUserModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingUser(null);
        }}
        onSave={handleSaveUser}
        user={editingUser}
        isSaving={isSavingUser}
      />
    </div>
  );
}

