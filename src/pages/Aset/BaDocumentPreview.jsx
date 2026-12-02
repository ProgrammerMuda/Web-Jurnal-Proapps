import { personTitle } from '@/pages/Pembelian/data.js';
import { stampLabel } from '@/pages/Pembelian/ApprovalLog.jsx';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { rp } from '@/pages/Pembelian/docPdf.js';
import { accountLabel, BA_TYPES } from './data.js';
import { disposalValues } from './calc.js';
import './BaDocumentPreview.css';

const nameOnly = (name = '') => name.split(' · ')[0];

function Signature({ label, name, role, stamp, signature, approved }) {
  const signatureHint = label === 'Dibuat oleh'
    ? approved ? 'Tanda tangan tidak tersimpan' : 'Menunggu tanda tangan'
    : stamp ? 'Persetujuan tercatat di aplikasi' : 'Menunggu persetujuan';
  return <div className="ba-document-sign">
    <span>{label}</span>
    <div className="ba-document-signature">
      {signature?.strokes?.length ? <svg viewBox={`0 0 ${Math.round((signature.ratio || 3) * 1000)} 1000`} preserveAspectRatio="xMinYMid meet" role="img" aria-label={`Tanda tangan ${label.toLowerCase()}`}>
        {signature.strokes.map((stroke, index) => <polyline key={index} points={stroke.map(([x, y]) => `${Math.round(x * (signature.ratio || 3) * 1000)},${Math.round(y * 1000)}`).join(' ')} fill="none" stroke="#0f172a" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />)}
      </svg> : <small>{signatureHint}</small>}
    </div>
    <strong>{name || '-'}</strong>
    <span>{role}</span>
    {stamp && <small>{stamp}</small>}
  </div>;
}

function AssetField({ label, value }) {
  return <div className="ba-document-asset-field"><span>{label}</span><strong>{value || '-'}</strong></div>;
}

export default function BaDocumentPreview({ ba, asset }) {
  const type = BA_TYPES[ba.type];
  const approved = ba.status === 'disetujui';
  const values = type.journal ? disposalValues(asset, { journalDate: ba.journalDate ?? ba.eventDate, cutoff: ba.cutoff, proceeds: ba.proceeds, type: ba.type }) : null;
  const outcome = values && (ba.type === 'hibah' ? `Beban hibah ${rp(values.nbv)}` : `${values.result >= 0 ? 'Laba' : 'Rugi'} pelepasan ${rp(Math.abs(values.result))}`);
  const evidence = ba.evidence ?? [];

  return <div className="ba-document-scroller" aria-label="Pratinjau PDF berita acara">
    <article className="ba-document-paper">
      <header className="ba-document-header">
        <h3>BERITA ACARA {type.title} ASET</h3>
        <p>Nomor: {ba.number}</p>
      </header>

      <section className="ba-document-section ba-document-asset">
        <h4>ASET</h4>
        <h5>{asset.name}</h5>
        <div className="ba-document-asset-grid">
          <AssetField label="Kode" value={asset.code} />
          <AssetField label="Merek / tipe" value={[asset.brand, asset.model].filter(Boolean).join(' ') || '-'} />
          <AssetField label="Nomor seri" value={asset.serial} />
          <AssetField label="Lokasi" value={asset.location} />
          <AssetField label="Diperoleh" value={formatDate(asset.acqDate)} />
          <AssetField label="PIC saat ini" value={asset.pic} />
          {!type.journal && <>
            <AssetField label="Lokasi tujuan" value={ba.mutasi?.location} />
            <AssetField label="PIC baru" value={ba.mutasi?.pic} />
          </>}
        </div>
      </section>

      <section className="ba-document-section">
        <div className="ba-document-section-head"><h4>KRONOLOGI</h4><span>Tanggal kejadian: {ba.eventDate ? formatDate(ba.eventDate) : 'Belum diisi'}</span></div>
        <p className="ba-document-story">{ba.story || 'Kronologi akan tampil di sini.'}</p>
      </section>

      <section className="ba-document-section">
        <h4>BUKTI PENDUKUNG</h4>
        <p className="ba-document-evidence">{evidence.length ? evidence.join(', ') : 'Belum ada bukti.'}</p>
      </section>

      {values ? <section className="ba-document-section">
        <div className="ba-document-section-head"><h4>NILAI ASET</h4><span>{approved ? 'Nilai saat disetujui' : 'Perkiraan, angka final dihitung saat disetujui'}</span></div>
        <div className="ba-document-amounts">
          <div><span>Nilai perolehan</span><strong>{rp(asset.cost)}</strong></div>
          <div><span>Akumulasi penyusutan</span><strong>{rp(values.accum)}</strong></div>
          <div><span>Nilai buku</span><strong>{rp(values.nbv)}</strong></div>
          <div><span>{type.proceedsLabel ?? 'Uang diterima'}</span><strong>{rp(values.proceeds)}</strong></div>
          <div className="ba-document-total"><span>{outcome?.replace(/ Rp .*/, '')}</span><strong>{rp(ba.type === 'hibah' ? values.nbv : Math.abs(values.result))}</strong></div>
          {values.proceeds > 0 && ba.receiptAccount && <p>Diterima di {accountLabel(ba.receiptAccount)}</p>}
        </div>
      </section> : <section className="ba-document-section"><h4>SERAH TERIMA</h4><p className="ba-document-evidence">Lokasi dan PIC diperbarui setelah kedua persetujuan selesai. Tidak ada jurnal pelepasan.</p></section>}

      <section className="ba-document-signers">
        <Signature label="Dibuat oleh" name={nameOnly(ba.createdBy)} role={ba.createdRole ? personTitle(ba.createdRole) : 'Pengaju'} stamp={ba.log?.[0] ? stampLabel(ba.log[0].at) : ''} signature={ba.signature} approved={approved} />
        {['cfo', 'bm'].map((role) => {
          const approval = ba.approvals?.[role];
          return <Signature key={role} label={role === 'cfo' ? 'Disetujui Chief Finance' : 'Disetujui Building Manager'} name={approval ? nameOnly(approval.by) : ''} role={personTitle(role)} stamp={approval ? stampLabel(approval.at) : ''} signature={approval?.signature} />;
        })}
      </section>
    </article>
  </div>;
}
