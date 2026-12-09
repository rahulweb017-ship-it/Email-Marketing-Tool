import clsx from 'clsx';
import type { PaymentStatus } from '../../api/whatsapp';

const STYLES: Record<PaymentStatus, { label: string; className: string }> = {
  created: { label: 'Waiting', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  partially_paid: { label: 'Part paid', className: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300' },
  paid: { label: 'Paid', className: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  expired: { label: 'Expired', className: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' },
  cancelled: { label: 'Cancelled', className: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const s = STYLES[status] || STYLES.created;
  return <span className={clsx('px-2 py-0.5 text-[11px] font-medium rounded-full', s.className)}>{s.label}</span>;
}
