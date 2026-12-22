import DataTable from '../../common/DataTable';
import { Avatar, AvatarFallback, AvatarImage } from '../../ui/avatar';
import RoleBadge from '../../common/RoleBadge';
import UserActionsMenu from './UserActionsMenu';
import { Users, Mail, Phone, Calendar } from 'lucide-react';

export default function UserTable({
  users = [],
  loading,
  currentAdminId,
  actionLoadingId,
  canManage,
  onRoleChange,
  onDeleteUser,
  onEditUser,
  onToggleStatus,
}) {
  const columns = [
    {
      header: 'User',
      headerClassName: 'py-3 px-3 font-semibold whitespace-nowrap',
      cellClassName: 'py-2.5 px-3',
      render: (u) => {
        const isCurrentAdmin = u.id === currentAdminId;
        return (
          <div className="flex items-center gap-2.5 min-w-[150px]">
            <Avatar className="h-9 w-9 shrink-0 bg-pink-100 text-[#b7004d] font-bold">
              {u.avatarUrl ? (
                <AvatarImage src={u.avatarUrl} alt={u.fullName} className="object-cover" />
              ) : (
                <AvatarFallback>{(u.fullName || u.email || 'U').charAt(0).toUpperCase()}</AvatarFallback>
              )}
            </Avatar>
            <div className="min-w-0">
              <div className="font-bold text-gray-900 flex items-center gap-1.5 whitespace-nowrap">
                <span className="truncate max-w-[150px]" title={u.fullName || 'Anonymous User'}>
                  {u.fullName || 'Anonymous User'}
                </span>
                {isCurrentAdmin && (
                  <span className="text-[10px] font-bold bg-pink-100 text-[#b7004d] px-1.5 py-0.2 rounded-full shrink-0">
                    You
                  </span>
                )}
              </div>
              <span className="text-[11px] text-gray-400 font-mono whitespace-nowrap">UID: {u.id.slice(0, 8)}...</span>
            </div>
          </div>
        );
      }
    },
    {
      header: 'Contact',
      headerClassName: 'py-3 px-3 font-semibold whitespace-nowrap',
      cellClassName: 'py-2.5 px-3 min-w-[160px]',
      render: (u) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-gray-700">
            <Mail className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span className="truncate max-w-[200px]" title={u.email || ''}>
              {u.email || 'No email registered'}
            </span>
          </div>
          {u.phone && (
            <div className="flex items-center gap-1.5 text-xs text-gray-500 whitespace-nowrap">
              <Phone className="h-3 w-3 text-gray-400 shrink-0" />
              <span>{u.phone}</span>
            </div>
          )}
        </div>
      )
    },
    {
      header: 'Role',
      headerClassName: 'py-3 px-3 font-semibold whitespace-nowrap',
      cellClassName: 'py-2.5 px-3 whitespace-nowrap',
      render: (u) => <RoleBadge role={u.role} />
    },
    {
      header: 'Status',
      headerClassName: 'py-3 px-3 font-semibold whitespace-nowrap',
      cellClassName: 'py-2.5 px-3 whitespace-nowrap',
      render: (u) => {
        const isActive = u.isActive !== false;
        return (
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
              isActive
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                : 'bg-rose-50 text-rose-700 border border-rose-200/80'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
              }`}
            />
            {isActive ? 'Active' : 'Deactivated'}
          </span>
        );
      }
    },
    {
      header: 'Joined Date',
      headerClassName: 'py-3 px-3 font-semibold whitespace-nowrap',
      cellClassName: 'py-2.5 px-3 whitespace-nowrap',
      render: (u) => {
        const joinFormatted = u.createdAt 
          ? new Date(u.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'N/A';
        return (
          <div className="flex items-center gap-1.5 text-xs text-gray-500 whitespace-nowrap">
            <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>{joinFormatted}</span>
          </div>
        );
      }
    },
  ];

  if (canManage) {
    columns.push({
      header: 'Actions',
      headerClassName: 'py-3 px-3 text-right whitespace-nowrap',
      cellClassName: 'py-2.5 px-3 text-right whitespace-nowrap',
      render: (u) => (
        <UserActionsMenu
          user={u}
          currentAdminId={currentAdminId}
          actionLoadingId={actionLoadingId}
          onRoleChange={onRoleChange}
          onDeleteUser={onDeleteUser}
          onEditUser={onEditUser}
          onToggleStatus={onToggleStatus}
        />
      )
    });
  }

  return (
    <DataTable
      columns={columns}
      data={users}
      loading={loading}
      loadingMessage="Loading user data..."
      emptyTitle="No users found"
      emptyMessage="Try adjusting your search query or role filter."
      emptyIcon={Users}
    />
  );
}
