export const TABLE_STATUS_META = {
  available: {
    label: 'Available',
    short: 'Open',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    card: 'bg-emerald-50/70 border-emerald-300 hover:border-emerald-500 text-emerald-950',
    darkCard: 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200',
    ring: 'ring-emerald-400',
    hex: '#10B981',
  },
  occupied: {
    label: 'Occupied',
    short: 'Seated',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    card: 'bg-rose-50/75 border-rose-300 hover:border-rose-500 text-rose-950',
    darkCard: 'bg-rose-500/10 border-rose-500/40 text-rose-200',
    ring: 'ring-rose-400',
    hex: '#EF4444',
  },
  reserved: {
    label: 'Reserved',
    short: 'Reserved',
    dot: 'bg-amber-400',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    card: 'bg-amber-50/80 border-amber-300 hover:border-amber-500 text-amber-950',
    darkCard: 'bg-amber-500/10 border-amber-500/40 text-amber-200',
    ring: 'ring-amber-400',
    hex: '#F59E0B',
  },
  in_progress: {
    label: 'Order in Progress',
    short: 'Cooking',
    dot: 'bg-blue-500',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    card: 'bg-blue-50/80 border-blue-300 hover:border-blue-500 text-blue-950',
    darkCard: 'bg-blue-500/10 border-blue-500/40 text-blue-200',
    ring: 'ring-blue-400',
    hex: '#3B82F6',
  },
  ready: {
    label: 'Food Ready to Serve',
    short: 'Ready!',
    dot: 'bg-orange-500',
    badge: 'bg-orange-100 text-orange-800 border-orange-300',
    card: 'bg-orange-50 border-orange-400 hover:border-orange-600 text-orange-950 shadow-md',
    darkCard: 'bg-orange-500/15 border-orange-500/60 text-orange-200',
    ring: 'ring-orange-400',
    hex: '#F97316',
  },
};

export const ITEM_STATUS_META = {
  received: {
    label: 'Order Received',
    short: 'Received',
    pill: 'bg-slate-100 text-slate-700 border-slate-200',
    darkPill: 'bg-slate-700/70 text-slate-200 border-slate-600',
  },
  preparing: {
    label: 'Preparing',
    short: 'Preparing',
    pill: 'bg-blue-50 text-blue-700 border-blue-200',
    darkPill: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  },
  ready: {
    label: 'Ready to Serve',
    short: 'Ready',
    pill: 'bg-orange-100 text-orange-800 border-orange-300',
    darkPill: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
  },
  completed: {
    label: 'Completed',
    short: 'Served',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    darkPill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  cancelled: {
    label: 'Cancelled',
    short: 'Cancelled',
    pill: 'bg-rose-50 text-rose-600 border-rose-200 line-through',
    darkPill: 'bg-rose-500/15 text-rose-300 border-rose-500/40 line-through',
  },
};

export const ROLE_META = {
  waiter: { label: 'Waiter', home: '/waiter', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  kitchen: { label: 'Kitchen Chef', home: '/kitchen', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  manager: { label: 'Manager', home: '/manager', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  admin: { label: 'Administrator', home: '/admin', badge: 'bg-violet-50 text-violet-700 border-violet-200' },
};

export const STATIONS = [
  { value: 'hot_kitchen', label: 'Hot Kitchen' },
  { value: 'cold_prep', label: 'Cold Prep' },
  { value: 'grill', label: 'Grill' },
  { value: 'pastry', label: 'Pastry' },
  { value: 'bar', label: 'Bar & Drinks' },
];

export const PERMISSION_LABELS = {
  can_create_order: 'Create & submit orders',
  can_cancel_order: 'Cancel orders / dishes',
  can_manage_tables: 'Update table statuses',
  can_edit_menu: 'Add / edit menu items',
  can_toggle_availability: 'Mark dishes unavailable (86)',
  can_send_announcement: 'Broadcast staff announcements',
  can_view_reports: 'View sales & analytics',
  can_manage_staff: 'Manage staff accounts',
  can_manage_inventory: 'Adjust inventory stock',
};

export const REQUEST_TYPES = [
  { type: 'water', label: 'Water', desc: 'Refill carafe / glasses' },
  { type: 'extra_plates', label: 'Extra Plates', desc: 'Side or sharing plates' },
  { type: 'tissues', label: 'Tissues', desc: 'Napkins / wet wipes' },
  { type: 'bill', label: 'Bring Bill', desc: 'Guest requested check' },
  { type: 'cleaning', label: 'Table Clear', desc: 'Spill or busser needed' },
  { type: 'assistance', label: 'Urgent Help', desc: 'Alert manager immediately' },
];

export function formatCurrency(value, symbol = '₹') {
  const num = Number(value || 0);
  if (symbol === '₹') {
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${symbol}${num.toFixed(2)}`;
}

export function elapsedMinutes(isoString) {
  if (!isoString) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 60000));
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const mins = elapsedMinutes(isoString);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  return new Date(isoString).toLocaleDateString();
}
