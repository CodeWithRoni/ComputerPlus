// Words the admin panel shows for stored values (payment methods, payment states, logged actions).
export const paymentMethod = (method) => ({ cod: 'Cash on delivery', bkash: 'bKash', online: 'Online (SSLCommerz)' }[method] || method || '—');

const paymentStates = {
  pending: ['Pending', 'warn'], paid: ['Paid', 'ok'], verified: ['Verified', 'ok'], invalid: ['Not received', 'bad'],
  failed: ['Failed', 'bad'], cancelled: ['Cancelled', 'muted'],
};
export const paymentState = (status) => paymentStates[status] || [status || 'Unrecorded', 'muted'];

/** "admin.couriers.save" → "Saved courier settings"; reads are not worth listing. */
const actions = {
  'admin.product.upsert': 'Saved a product', 'admin.product.delete': 'Deleted a product', 'admin.settings.save': 'Saved store settings',
  'admin.messaging.save': 'Saved email & SMS settings', 'admin.messaging.test': 'Sent a test email or SMS',
  'admin.payments.sslcommerz.save': 'Saved SSLCommerz settings', 'admin.couriers.save': 'Saved courier settings',
  'admin.couriers.test': 'Checked a courier connection', 'admin.courier.book': 'Booked a parcel', 'admin.courier.refresh': 'Checked a parcel status',
  'admin.shipping.save': 'Saved delivery charges', 'admin.bkash.save': 'Saved bKash settings', 'admin.workspace.save': 'Saved a record',
  'admin.workspace.createAdmin': 'Added an administrator', 'admin.workspace.setRole': 'Changed a role', 'admin.footer.save': 'Saved the footer',
  'admin.registration_email.save': 'Saved the signup email', 'admin.commerce.saveShipment': 'Saved courier details',
  'admin.commerce.saveInventory': 'Updated prices or stock', 'admin.taxonomy.import': 'Imported categories or brands',
};
export const isReadAction = (action) => /\.(get|list|messages|payments|shipment|available|sales)$/.test(action);
export const actionLabel = (action) => actions[action] || action.replace(/^admin\./, '').replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
