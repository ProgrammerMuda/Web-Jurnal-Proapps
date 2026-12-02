// Detail berita acara aset: data, dokumen BA, bukti, persetujuan Chief Finance lalu Building Manager, dan jurnalnya.
import { useState } from 'react';
import { ActionIcon, Badge, Box, Button, Card, Checkbox, Grid, Group, Menu, SimpleGrid, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import SignaturePad from '@/components/SignaturePad.jsx';
import { Check, ClipboardText, DotsThreeVertical, DownloadSimple, FilePdf, FileText, Info, Paperclip, X } from '@/components/Icon.jsx';
import AttachmentList from '@/pages/Pembelian/Attachments.jsx';
import ApprovalLog, { chainSteps } from '@/pages/Pembelian/ApprovalLog.jsx';
import { BackLink, Callout, CardHead, CopyIcon, EmptyState, FormModal, RoleChip, Section, StatusPill } from '@/pages/Pembelian/components.jsx';
import { ReasonModal } from '@/pages/Pembelian/Dialogs.jsx';
import JournalCard from '@/pages/Pembelian/JournalCard.jsx';
import { isApproverTurn, logEntry, pendingApprover, roleLabel, samePerson, signApproval, withLog } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { accountLabel, addYm, BA_STATUS, BA_TYPES, TODAY, ym } from './data.js';
import { disposalLines, disposalValues, openDate } from './calc.js';
import { downloadBa } from './baPdf.js';
import BaDocumentPreview from './BaDocumentPreview.jsx';
import { openJournal, row, rp } from './ui.jsx';

function DetailFact({ label, value, detail }) {
  return (
    <Box style={{ minWidth: 0 }}>
      <Text fz={11} fw={600} c="slate.6">{label}</Text>
      <Text component="div" fz="sm" fw={700} c="slate.9" mt={4} style={{ overflowWrap: 'anywhere' }}>{value}</Text>
      {detail && <Text fz="xs" c="slate.6" mt={3} style={{ overflowWrap: 'anywhere' }}>{detail}</Text>}
    </Box>
  );
}

export default function BaDetail({ ctx, id }) {
  const { aset, role, go, saveBa, saveAsset } = ctx;
  const [modal, setModal] = useState(null);
  const [approvalSignature, setApprovalSignature] = useState(null);
  const [documentVerified, setDocumentVerified] = useState(false);
  const ba = aset.bas.find((b) => b.id === id);
  if (!ba) {
    return (
      <>
        <BackLink label="Kembali ke daftar berita acara" onClick={() => go({ name: 'tab', tab: 'ba' })} />
        <Card withBorder radius="lg" bg="white"><EmptyState icon={ClipboardText} title="Berita acara tidak ditemukan" text="Mungkin tautannya salah." /></Card>
      </>
    );
  }
  const asset = aset.assets.find((a) => a.id === ba.assetId);
  const t = BA_TYPES[ba.type];
  const pending = ba.status === 'diajukan';
  const approved = ba.status === 'disetujui';
  const own = samePerson(role, ba.createdBy);
  const turn = pending && isApproverTurn(role, ba, 'assetBa');
  const canApprove = turn && !own;
  const canCancel = pending && (own || role === 'superadmin');
  const journalDate = approved ? ba.journalDate : openDate(ba.eventDate, TODAY);
  const v = t.journal ? disposalValues(asset, approved ? ba : { journalDate, proceeds: ba.proceeds, type: ba.type }) : null;
  const lines = v ? disposalLines(asset, ba, v) : [];

  const closeApproval = () => {
    setModal(null);
    setApprovalSignature(null);
    setDocumentVerified(false);
  };

  const approve = () => {
    if (ba.docMode === 'sistem' && !approvalSignature?.strokes?.length) return;
    if (ba.docMode === 'unggah' && !documentVerified) return;
    const slot = pendingApprover(ba, 'assetBa');
    const { doc: signed, complete } = signApproval(ba, 'assetBa', role);
    const doc = {
      ...signed,
      approvals: {
        ...signed.approvals,
        [slot]: {
          ...signed.approvals[slot],
          ...(ba.docMode === 'sistem' ? { signature: approvalSignature } : { verifiedDoc: true }),
        },
      },
    };
    // Tanda tangan pertama (Chief Finance) belum menyelesaikan BA: lanjut ke Building Manager.
    if (!complete) {
      saveBa(doc);
      toast(`${ba.number} disetujui. Lanjut ke ${roleLabel(pendingApprover(doc, 'assetBa'))}.`);
      closeApproval();
      return;
    }
    const jd = openDate(ba.eventDate, TODAY);
    saveBa({ ...doc, status: 'disetujui', approvedAt: TODAY, journalDate: jd, cutoff: addYm(ym(jd), -1) });
    if (ba.type === 'mutasi') saveAsset({ ...asset, location: ba.mutasi.location, pic: ba.mutasi.pic });
    toast(t.journal ? `${ba.number} disetujui. ${asset.code} keluar dari daftar aset aktif.` : `${ba.number} disetujui. Lokasi dan PIC ${asset.code} diperbarui.`);
    closeApproval();
  };
  const reject = (note) => {
    saveBa(withLog({ ...ba, status: 'ditolak', rejectNote: note }, logEntry(role, 'tolak', { step: pendingApprover(ba, 'assetBa'), note })));
    toast(`${ba.number} ditolak.`, 'Ditolak');
    setModal(null);
  };
  const cancel = (note) => {
    saveBa(withLog({ ...ba, status: 'dibatalkan', cancelNote: note }, logEntry(role, 'batal', { note })));
    toast(`${ba.number} dibatalkan.`, 'Dibatalkan');
    setModal(null);
  };
  const primary = canApprove ? (
    <Button radius="md" leftSection={<Check size={16} />} onClick={() => setModal('approve')}>
      {ba.docMode === 'unggah' ? 'Verifikasi & setujui' : 'Tanda tangani & setujui'}
    </Button>
  ) : null;
  const menu = [
    canApprove && { label: 'Tolak', icon: X, color: 'red', onClick: () => setModal('reject') },
    canCancel && { label: 'Batalkan pengajuan', icon: X, color: 'red', onClick: () => setModal('cancel') },
  ].filter(Boolean);

  const steps = chainSteps(ba, 'assetBa', { rejected: ba.status === 'ditolak', active: pending || ba.status === 'ditolak' });
  const approvalSummary = approved
    ? 'Chief Finance dan Building Manager sudah menyetujui'
    : ba.approvals?.cfo
      ? 'Chief Finance sudah menyetujui; menunggu Building Manager'
      : pending
        ? 'Menunggu Chief Finance dan Building Manager'
        : 'Persetujuan tidak dilanjutkan';

  return (
    <>
      <BackLink label="Kembali ke daftar berita acara" onClick={() => go({ name: 'tab', tab: 'ba' })} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon size={52} radius="md" color="primary.9"><ClipboardText size={26} /></ThemeIcon>
            <Box style={{ minWidth: 0 }}>
              <Group gap="xs" wrap="wrap">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9">{ba.number}</Title>
                <CopyIcon value={ba.number} size={16} />
                <StatusPill map={BA_STATUS} status={ba.status} approval={{ doc: ba, kind: 'assetBa' }} />
              </Group>
              <Text fz="sm" c="slate.6">{t.label} · {asset.code} {asset.name}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            {pending && !canApprove && <Group gap={6}><Text fz="xs" c="slate.7">Menunggu</Text><RoleChip role={pendingApprover(ba, 'assetBa')} /></Group>}
            {primary}
            {menu.length > 0 && (
              <Menu position="bottom-end" width={220} shadow="md" withinPortal>
                <Menu.Target>
                  <ActionIcon variant="default" size={36} radius="md" aria-label="Aksi lainnya"><DotsThreeVertical size={18} /></ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {menu.map((m) => <Menu.Item key={m.label} color={m.color} leftSection={<m.icon size={16} />} onClick={m.onClick}>{m.label}</Menu.Item>)}
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>
        </Group>
      </Card>

      {turn && own && (
        <Callout tone="stop" title="Tidak bisa menyetujui BA sendiri">Berita acara ini Anda ajukan. Persetujuannya harus dari penyetuju lain.</Callout>
      )}
      {canApprove && (
        <Callout tone="info" title="Perlu persetujuan Anda">
          {t.journal
            ? `Setelah persetujuan terakhir, ${asset.code} keluar dari daftar aset dan jurnal pelepasan dibuat tanggal ${formatDate(journalDate)}. Penyusutan berhenti di bulan sebelumnya.`
            : `Setelah persetujuan terakhir, lokasi dan PIC ${asset.code} diperbarui. Tidak ada jurnal.`}
          {ba.docMode === 'unggah' && ' Periksa tanda tangan lengkap pada dokumen yang diunggah dan kecocokannya dengan data di halaman ini.'}
        </Callout>
      )}
      {ba.status === 'ditolak' && <Callout tone="stop" title="Ditolak">{ba.rejectNote} Aset tetap aktif; ajukan BA baru bila perlu.</Callout>}
      {ba.status === 'dibatalkan' && <Callout tone="stop" title="Dibatalkan pengaju">{ba.cancelNote}</Callout>}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Aset, kejadian, dan pengajuan">Informasi berita acara</CardHead>
              </Box>
              <Group justify="space-between" align="flex-start" gap="md" wrap="wrap" px="lg" py="md">
                <DetailFact
                  label="Aset terkait"
                  value={
                    <UnstyledButton onClick={() => go({ name: 'detail', id: asset.id })} aria-label={`Lihat aset ${asset.code}`}>
                      <Text fz="md" fw={700} c="primary.9">{asset.name}</Text>
                      <Text fz="xs" c="slate.6">{asset.code}</Text>
                    </UnstyledButton>
                  }
                />
                <Badge size="md" radius="sm" color="primary" variant="light" tt="none">{t.label}</Badge>
              </Group>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <DetailFact label="Tanggal kejadian" value={formatDate(ba.eventDate)} detail={approved && t.journal ? `Tanggal jurnal ${formatDate(ba.journalDate)}` : null} />
                <DetailFact label="Diajukan oleh" value={ba.createdBy?.split(' · ')[0] || 'Tidak diketahui'} detail={`${roleLabel(ba.createdRole)} · ${formatDate(ba.createdAt)}`} />
              </SimpleGrid>
              {ba.type === 'mutasi' && (
                <Box px="lg" py="md" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="xs" fw={700} c="slate.7" mb="sm">Perubahan setelah disetujui</Text>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
                    <DetailFact label="Lokasi baru" value={ba.mutasi?.location || 'Tidak berubah'} detail={`Sebelumnya ${ba.mutasi?.fromLocation || asset.location}`} />
                    <DetailFact label="PIC baru" value={ba.mutasi?.pic || 'Tidak berubah'} detail={`Sebelumnya ${ba.mutasi?.fromPic || asset.pic || 'Tidak ada'}`} />
                  </SimpleGrid>
                </Box>
              )}
              {t.proceeds !== 'none' && (
                <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="md" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Box>
                    <Text fz="xs" fw={700} c="slate.8">{t.proceedsLabel}</Text>
                    <Text fz="xs" c="slate.6">{ba.proceeds && ba.receiptAccount ? `Diterima di ${accountLabel(ba.receiptAccount)}` : 'Tidak ada uang yang diterima'}</Text>
                  </Box>
                  <Text fz="lg" fw={700} c="slate.9">{ba.proceeds ? rp(ba.proceeds) : 'Tidak ada'}</Text>
                </Group>
              )}
              <Box px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Text fz="xs" fw={700} c="slate.7" mb={6}>Kronologi kejadian</Text>
                <Text fz="sm" c="slate.9" lh={1.6} style={{ whiteSpace: 'pre-wrap' }}>{ba.story || 'Kronologi belum tersedia.'}</Text>
              </Box>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Group justify="space-between" align="center" gap="sm" wrap="wrap" px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={FileText} desc={ba.docMode === 'unggah' ? 'Berkas resmi yang diunggah untuk persetujuan' : 'PDF disusun dari data berita acara'}>Dokumen berita acara</CardHead>
                <Badge size="sm" radius="sm" variant="light" color="primary" tt="none">{ba.docMode === 'unggah' ? 'Dokumen perusahaan' : 'Dibuat di ProApps'}</Badge>
              </Group>
              <Stack gap="lg" p="lg">
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <DetailFact label="Nomor BA ProApps" value={ba.number} />
                  {ba.docMode === 'unggah'
                    ? <DetailFact label="Nomor BA perusahaan" value={ba.clientNo || 'Tidak dicantumkan'} />
                    : <DetailFact label="Persetujuan dokumen" value={BA_STATUS[ba.status]?.label || ba.status} detail={approvalSummary} />}
                </SimpleGrid>
                <Box pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="sm" fw={700} c="slate.9">Berkas utama</Text>
                  <Text fz="xs" c="slate.6" mb="sm">{ba.docMode === 'unggah' ? 'Dokumen perusahaan yang diperiksa oleh penyetuju' : 'Unduh PDF atau periksa isinya pada pratinjau di bawah'}</Text>
                  {ba.docMode === 'unggah' ? (
                    ba.docFiles?.length
                      ? <AttachmentList names={ba.docFiles} label="Dokumen BA" />
                      : <Text fz="sm" c="red.7">Berkas berita acara tidak tersedia.</Text>
                  ) : (
                    <Group justify="space-between" gap="md" wrap="wrap" p="sm" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
                      <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                        <ThemeIcon variant="light" color="red" size={40} radius="md"><FilePdf size={20} /></ThemeIcon>
                        <Box style={{ minWidth: 0 }}>
                          <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{ba.number.replace(/\//g, '-')}.pdf</Text>
                          <Text fz="xs" c="slate.6">{approvalSummary}</Text>
                        </Box>
                      </Group>
                      <Button variant="default" radius="md" size="sm" leftSection={<DownloadSimple size={16} />} onClick={() => downloadBa(ba, asset, aset.settings)}>Unduh PDF</Button>
                    </Group>
                  )}
                </Box>
                {ba.docMode !== 'unggah' && (
                  <Box pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                    <Text fz="sm" fw={700} c="slate.9">Pratinjau dokumen</Text>
                    <Text fz="xs" c="slate.6" mb="sm">Isi PDF mengikuti data dan persetujuan berita acara ini.</Text>
                    <BaDocumentPreview ba={ba} asset={asset} />
                  </Box>
                )}
                {ba.docFinal?.length > 0 && (
                  <Box pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                    <Group gap="xs" mb="sm"><Text fz="sm" fw={700} c="slate.9">Arsip dokumen sebelumnya</Text><Badge size="xs" color="gray" variant="light" tt="none">Arsip</Badge></Group>
                    <AttachmentList names={ba.docFinal} label="Dokumen BA final" />
                  </Box>
                )}
              </Stack>
            </Card>

            <Section divided icon={Paperclip} title="Bukti pendukung" description="Foto kondisi, surat vendor, laporan kehilangan">
              {ba.evidence?.length ? <AttachmentList names={ba.evidence} label="Bukti pendukung" /> : <Text fz="xs" c="slate.6">Tidak ada lampiran.</Text>}
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            {v && (
              <Card withBorder radius="lg" padding={0} bg="white">
                <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                  <CardHead icon={Info} desc={approved ? 'Nilai saat dilepas' : 'Perkiraan, dihitung ulang saat disetujui'}>Nilai</CardHead>
                </Box>
                <Stack gap={6} p="lg">
                  {row('Nilai perolehan', rp(asset.cost))}
                  {row('Akumulasi', `-${rp(v.accum)}`)}
                  {row('Nilai buku', rp(v.nbv), { fw: 700 })}
                  {v.proceeds > 0 && row(t.proceedsLabel, rp(v.proceeds))}
                  {ba.type === 'hibah'
                    ? row('Beban sumbangan', rp(v.nbv), { c: 'red.7', fw: 700 })
                    : row(v.result >= 0 ? 'Laba' : 'Rugi', rp(Math.abs(v.result)), { c: v.result >= 0 ? 'green.8' : 'red.7', fw: 700 })}
                </Stack>
              </Card>
            )}
            <ApprovalLog steps={steps} log={ba.log ?? []} title="Log persetujuan" />
            {t.journal && (
              <JournalCard
                title={approved ? 'Jurnal pelepasan' : 'Jurnal saat disetujui'}
                lines={approved || pending ? lines : []}
                description={`Tanggal ${formatDate(journalDate)}${approved ? '' : ' (perkiraan)'}`}
                onDetail={approved ? () => openJournal(`as-ba-${ba.id}`) : undefined}
                empty="BA ini tidak dijurnal karena ditolak atau dibatalkan."
              />
            )}
          </Stack>
        </Grid.Col>
      </Grid>

      <FormModal
        opened={modal === 'approve'}
        onClose={closeApproval}
        size={540}
        icon={Check}
        title={ba.docMode === 'unggah' ? `Verifikasi & setujui ${ba.number}?` : `Tanda tangani & setujui ${ba.number}?`}
        footer={<><Button variant="default" radius="md" onClick={closeApproval}>Batal</Button><Button radius="md" disabled={ba.docMode === 'unggah' ? !documentVerified || !ba.docFiles?.length : !approvalSignature?.strokes?.length} onClick={approve}>{ba.docMode === 'unggah' ? 'Verifikasi & setujui' : 'Tanda tangani & setujui'}</Button></>}
      >
        <Stack gap="md">
          <Text fz="sm" c="slate.8">
            {t.journal
              ? `${asset.code} ${asset.name} dilepas dengan ${v.result >= 0 ? `laba ${rp(v.result)}` : ba.type === 'hibah' ? `beban sumbangan ${rp(v.nbv)}` : `rugi ${rp(-v.result)}`}. Jurnal dibuat tanggal ${formatDate(journalDate)} setelah persetujuan terakhir.`
              : `Lokasi ${asset.code} pindah ke ${ba.mutasi.location}${ba.mutasi.pic ? `, PIC ${ba.mutasi.pic}` : ''} setelah persetujuan terakhir.`}
          </Text>
          {ba.docMode === 'unggah' ? (
            <>
              <AttachmentList names={ba.docFiles ?? []} label="Dokumen BA" />
              {!ba.docFiles?.length && <Text fz="xs" c="red.7">Berkas BA tidak tersedia. Dokumen ini tidak dapat diverifikasi.</Text>}
              <Checkbox
                checked={documentVerified}
                onChange={(ev) => setDocumentVerified(ev.currentTarget.checked)}
                label="Saya sudah memeriksa tanda tangan pengaju, Chief Finance, Building Manager, dan kecocokan dokumen dengan data BA"
                description="Persetujuan Anda dicatat di aplikasi. Berkas ini tetap menjadi arsip final."
              />
            </>
          ) : (
            <SignaturePad
              label="Tanda tangan Anda"
              withAsterisk
              description={`Akan tampil pada kolom ${roleLabel(pendingApprover(ba, 'assetBa'))} di PDF berita acara.`}
              value={approvalSignature}
              onChange={setApprovalSignature}
            />
          )}
        </Stack>
      </FormModal>
      <ReasonModal opened={modal === 'reject'} onClose={() => setModal(null)} title={`Tolak ${ba.number}`} label="Alasan penolakan" confirmLabel="Tolak" onConfirm={reject} />
      <ReasonModal opened={modal === 'cancel'} onClose={() => setModal(null)} title={`Batalkan ${ba.number}`} label="Alasan pembatalan" confirmLabel="Batalkan pengajuan" onConfirm={cancel} />
    </>
  );
}
