import { productOfItem } from '@/pages/Pembelian/journal.js';
import { isDpInvoice, isExpense, isRetentionRelease } from '@/pages/Pembelian/utils.js';
import { CATEGORIES, nextAssetCode } from './data.js';

// Hanya barang/jasa yang akun pembeliannya memang Aktiva Tetap yang masuk register aset.
// Nilai di faktur adalah DPP; PPN Masukan dan pembayaran tidak menambah nilai aset.
export function purchaseAssetsForInvoice(invoice, pb, products = [], contacts = [], existingAssets = []) {
  if (!invoice || invoice.cancelled || isDpInvoice(invoice) || isRetentionRelease(invoice) || isExpense(invoice)) return [];
  const groups = new Map();
  invoice.lines?.forEach((line, index) => {
    if (!(line.qty > 0) || !(line.price > 0)) return;
    const po = pb.pos.find((p) => p.id === (line.poId ?? invoice.poId));
    const item = po?.items.find((i) => i.id === line.itemId) ?? line;
    const product = productOfItem(products, item);
    const account = line.account ?? product?.buyAccount;
    const category = CATEGORIES.find((c) => c.asset === account)?.value;
    if (!category || product?.tracked) return;
    const key = `${po?.id ?? 'langsung'}:${item.id ?? product?.id ?? index}`;
    const receipt = pb.receipts.find((r) => r.id === line.receiptId);
    const group = groups.get(key) ?? {
      key, index, item, category, qty: 0, cost: 0,
      acquiredAt: receipt?.date ?? invoice.date,
    };
    group.qty += Number(line.qty);
    group.cost += Number(line.qty) * Number(line.price);
    if (receipt?.date && receipt.date < group.acquiredAt) group.acquiredAt = receipt.date;
    groups.set(key, group);
  });
  pb.returns.filter((ret) => ret.invoiceId === invoice.id && ret.status === 'selesai').forEach((ret) => {
    ret.lines.forEach((line) => {
      const key = `${invoice.poId ?? 'langsung'}:${line.itemId}`;
      const group = groups.get(key);
      if (!group) return;
      group.qty -= Number(line.qty) || 0;
      group.cost -= (Number(line.qty) || 0) * (Number(line.price) || 0);
    });
  });

  const vendor = pb.vendors.find((v) => v.id === invoice.vendorId);
  const contact = vendor && contacts.find((c) =>
    c.types?.includes('supplier') &&
    [c.company, c.displayName].some((name) => name?.trim() && name.trim().toLocaleLowerCase('id-ID') === vendor.name.trim().toLocaleLowerCase('id-ID')),
  );
  const output = [];
  for (const group of groups.values()) {
    const id = `ast-pb-${invoice.id}-${group.index}`;
    if (existingAssets.some((a) => a.id === id || (a.purchaseInvoiceId === invoice.id && a.purchaseLineKey === group.key))) continue;
    const cost = Math.round(group.cost);
    if (cost <= 0 || group.qty <= 0) continue;
    const name = group.item.desc ?? products.find((p) => p.id === group.item.productId)?.name ?? 'Aset dari pembelian';
    output.push({
      id,
      code: nextAssetCode([...existingAssets, ...output], group.category),
      name: group.qty > 1 ? `${name} (${group.qty} ${group.item.unit ?? 'unit'})` : name,
      category: group.category,
      source: 'pembelian',
      sourceRef: invoice.number,
      purchaseInvoiceId: invoice.id,
      purchaseLineKey: group.key,
      purchaseQty: group.qty,
      purchaseUnit: group.item.unit ?? 'unit',
      purchaseBaseName: name,
      purchaseVendorId: vendor?.id ?? '',
      vendorContactId: contact?.id ?? '',
      vendorName: vendor?.name ?? '',
      vendorPhone: vendor?.phone ?? '',
      vendorEmail: vendor?.email ?? '',
      vendorAddress: vendor?.address ?? '',
      acqDate: group.acquiredAt,
      cost,
      location: '',
      pic: '',
      condition: 'Baru',
      brand: '', model: '', serial: '', warrantyUntil: '', tag: '', note: '',
      files: invoice.files ?? [],
      accounts: null,
      dep: null,
      createdBy: invoice.createdBy ?? 'Accounting',
      createdAt: invoice.date,
    });
  }
  return output;
}
