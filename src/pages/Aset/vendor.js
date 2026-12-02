const sameName = (a, b) => String(a ?? '').trim().toLocaleLowerCase('id-ID') === String(b ?? '').trim().toLocaleLowerCase('id-ID');

const contactName = (contact) => contact.company?.trim() || contact.displayName;
const contactAddress = (contact) => [contact.billing?.address, contact.billing?.city, contact.billing?.province, contact.billing?.zip].filter(Boolean).join(', ');

export function vendorOptions(contacts = [], purchaseVendors = []) {
  return [
    {
      group: 'Kontak pemasok',
      items: contacts.filter((c) => !c.archived && c.types?.includes('supplier')).map((c) => ({ value: `contact:${c.id}`, label: contactName(c) })),
    },
    {
      group: 'Vendor pembelian',
      items: purchaseVendors.map((v) => ({ value: `purchase:${v.id}`, label: v.name })),
    },
  ].filter((group) => group.items.length > 0);
}

export function vendorSelection(asset, contacts = [], purchaseVendors = []) {
  if (asset.vendorContactId && contacts.some((c) => c.id === asset.vendorContactId)) return `contact:${asset.vendorContactId}`;
  if (asset.purchaseVendorId && purchaseVendors.some((v) => v.id === asset.purchaseVendorId)) return `purchase:${asset.purchaseVendorId}`;
  if (!asset.vendorName) return null;
  const contact = contacts.find((c) => sameName(contactName(c), asset.vendorName) || sameName(c.displayName, asset.vendorName));
  if (contact) return `contact:${contact.id}`;
  const vendor = purchaseVendors.find((v) => sameName(v.name, asset.vendorName));
  return vendor ? `purchase:${vendor.id}` : null;
}

export function vendorDetails(asset, contacts = [], purchaseVendors = []) {
  const selection = vendorSelection(asset, contacts, purchaseVendors);
  if (selection?.startsWith('contact:')) {
    const contact = contacts.find((c) => c.id === selection.slice(8));
    if (contact) return {
      name: contactName(contact), phone: contact.phone || contact.mobile || '',
      email: contact.email || '', address: contactAddress(contact), contactId: contact.id,
    };
  }
  if (selection?.startsWith('purchase:')) {
    const vendor = purchaseVendors.find((v) => v.id === selection.slice(9));
    if (vendor) return {
      name: vendor.name, phone: vendor.phone || asset.vendorPhone || '', email: vendor.email || asset.vendorEmail || '',
      address: vendor.address || asset.vendorAddress || '', contactId: null,
    };
  }
  return {
    name: asset.vendorName || '', phone: asset.vendorPhone || '',
    email: asset.vendorEmail || '', address: asset.vendorAddress || '', contactId: null,
  };
}

export function vendorPatch(selection, contacts = [], purchaseVendors = []) {
  const empty = { vendorContactId: '', purchaseVendorId: '', vendorName: '', vendorPhone: '', vendorEmail: '', vendorAddress: '' };
  if (!selection) return empty;
  const contactId = selection.startsWith('contact:') ? selection.slice(8) : '';
  const purchaseVendorId = selection.startsWith('purchase:') ? selection.slice(9) : '';
  const details = vendorDetails({ vendorContactId: contactId, purchaseVendorId }, contacts, purchaseVendors);
  return {
    vendorContactId: contactId, purchaseVendorId,
    vendorName: details.name, vendorPhone: details.phone,
    vendorEmail: details.email, vendorAddress: details.address,
  };
}
