// Detail berita acara aset: data, dokumen BA, bukti, persetujuan Chief Finance, dan jurnalnya.
import { useState } from 'react';
import { ActionIcon, Badge, Box, Button, Card, Grid, Group, Menu, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { DropField } from '@/components/DropField.jsx';
import { Check, ClipboardText, DotsThreeVertical, DownloadSimple, FilePdf, FileText, Info, Paperclip, UploadSimple, X } from '@/components/Icon.jsx';
import AttachmentList from '@/pages/Pembelian/Attachments.jsx';
import ApprovalLog, { chainSteps } from '@/pages/Pembelian/ApprovalLog.jsx';
import { BackLink, Callout, CardHead, CopyIcon, EmptyState, FormModal, RoleChip, Section, StatusPill } from '@/pages/Pembelian/components.jsx';
import { ReasonModal } from '@/pages/Pembelian/Dialogs.jsx';
import JournalCard from '@/pages/Pembelian/JournalCard.jsx';
import { isApproverTurn, logEntry, roleLabel, samePerson, signApproval, withLog } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { accountLabel, addYm, BA_STATUS, BA_TYPES, CAN_SUBMIT_BA, can, TODAY, ym } from './data.js';
import { disposalLines, disposalValues, openDate } from './calc.js';
import { downloadBa } from './baPdf.js';
import { InfoGrid, openJournal, row, rp } from './ui.jsx';

export default function BaDetail({ ctx, id }) {
  const { aset, role, go, saveBa, saveAsset } = ctx;
  const [modal, setModal] = useState(null);
  const [finalFiles, setFinalFiles] = useState([]);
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

  const approve = () => {
    const { doc } = signApproval(ba, 'assetBa', role);
    const jd = openDate(ba.eventDate, TODAY);
    saveBa({ ...doc, status: 'disetujui', approvedAt: TODAY, journalDate: jd, cutoff: addYm(ym(jd), -1) });
    if (ba.type === 'mutasi') saveAsset({ ...asset, location: ba.mutasi.location, pic: ba.mutasi.pic });
    toast(t.journal ? `${ba.number} disetujui. ${asset.code} keluar dari daftar aset aktif.` : `${ba.number} disetujui. Lokasi dan PIC ${asset.code} diperbarui.`);
    setModal(null);
  };
  const reject = (note) => {
    saveBa(withLog({ ...ba, status: 'ditolak', rejectNote: note }, logEntry(role, 'tolak', { step: 'cfo', note })));
    toast(`${ba.number} ditolak.`, 'Ditolak');
    setModal(null);
  };
  const cancel = (note) => {
    saveBa(withLog({ ...ba, status: 'dibatalkan', cancelNote: note }, logEntry(role, 'batal', { note })));
    toast(`${ba.number} dibatalkan.`, 'Dibatalkan');
    setModal(null);
  };
  const uploadFinal = () => {
    if (!finalFiles.length) return;
    saveBa({ ...ba, docFinal: finalFiles });
    toast('Dokumen final tersimpan.');
    setFinalFiles([]);
    setModal(null);
  };

  const needFinal = approved && ba.docMode === 'unggah' && !ba.docFinal?.length;
  let primary = null;
  if (canApprove) primary = <Button radius="md" leftSection={<Check size={16} />} onClick={() => setModal('approve')}>Setujui</Button>;
  else if (needFinal && can(CAN_SUBMIT_BA, role)) primary = <Button radius="md" leftSection={<UploadSimple size={16} />} onClick={() => setModal('final')}>Unggah dokumen final</Button>;
  const menu = [
    canApprove && { label: 'Tolak', icon: X, color: 'red', onClick: () => setModal('reject') },
    canCancel && { label: 'Batalkan pengajuan', icon: X, color: 'red', onClick: () => setModal('cancel') },
  ].filter(Boolean);

  const steps = chainSteps(ba, 'assetBa', { rejected: ba.status === 'ditolak', active: pending || ba.status === 'ditolak' });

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
            {pending && !canApprove && <Group gap={6}><Text fz="xs" c="slate.7">Menunggu</Text><RoleChip role="cfo" /></Group>}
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
        <Callout tone="stop" title="Tidak bisa menyetujui BA sendiri">Berita acara ini Anda ajukan. Persetujuannya harus dari Chief Finance lain.</Callout>
      )}
      {canApprove && (
        <Callout tone="info" title="Perlu persetujuan Anda">
          {t.journal
            ? `Setelah disetujui, ${asset.code} keluar dari daftar aset dan jurnal pelepasan dibuat tanggal ${formatDate(journalDate)}. Penyusutan berhenti di bulan sebelumnya.`
            : `Setelah disetujui, lokasi dan PIC ${asset.code} diperbarui. Tidak ada jurnal.`}
          {ba.docMode === 'unggah' && ' Periksa juga dokumen BA yang diunggah: isinya harus sama dengan data di halaman ini.'}
        </Callout>
      )}
      {ba.status === 'ditolak' && <Callout tone="stop" title="Ditolak">{ba.rejectNote} Aset tetap aktif; ajukan BA baru bila perlu.</Callout>}
      {ba.status === 'dibatalkan' && <Callout tone="stop" title="Dibatalkan pengaju">{ba.cancelNote}</Callout>}
      {needFinal && (
        <Callout tone="warn" title="Dokumen final belum diunggah">
          BA sudah disetujui dan jurnalnya sudah dibuat. Unggah versi yang sudah ditandatangani lengkap sebagai arsip; ini tidak menahan jurnal.
        </Callout>
      )}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Data yang disetujui dan dipakai untuk jurnal">Informasi berita acara</CardHead>
              </Box>
              <InfoGrid
                cols={3}
                cells={[
                  ['Aset', <UnstyledButton key="a" onClick={() => go({ name: 'detail', id: asset.id })}><Text fz="sm" fw={700} c="primary.9">{asset.code}</Text><Text fz={11} c="slate.6">{asset.name}</Text></UnstyledButton>],
                  ['Jenis', t.label],
                  ['Tanggal kejadian', formatDate(ba.eventDate)],
                  ['Diajukan oleh', <>{ba.createdBy?.split(' · ')[0]}<Text fz={11} c="slate.6" fw={400}>{roleLabel(ba.createdRole)} · {formatDate(ba.createdAt)}</Text></>],
                  ba.type === 'mutasi' && ['Lokasi', `${ba.mutasi.fromLocation} → ${ba.mutasi.location}`],
                  ba.type === 'mutasi' && ['PIC', `${ba.mutasi.fromPic || '–'} → ${ba.mutasi.pic || '–'}`],
                  t.proceeds !== 'none' && [t.proceedsLabel, ba.proceeds ? <>{rp(ba.proceeds)}<Text fz={11} c="slate.6" fw={400}>ke {accountLabel(ba.receiptAccount)}</Text></> : 'Tidak ada'],
                  approved && t.journal && ['Tanggal jurnal', formatDate(ba.journalDate)],
                ]}
              />
              <Box px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Text fz={11} fw={600} c="slate.6" mb={4}>Kronologi</Text>
                <Text fz="sm" c="slate.9" style={{ whiteSpace: 'pre-wrap' }}>{ba.story}</Text>
              </Box>
            </Card>

            <Section divided icon={FileText} title="Dokumen berita acara" description={ba.docMode === 'unggah' ? 'Dokumen perusahaan yang diunggah pengaju' : 'Dibuat dari ProApps berdasarkan data di atas'}
              right={ba.docMode === 'unggah' && approved && !needFinal && can(CAN_SUBMIT_BA, role) ? <Button size="compact-xs" variant="light" radius="md" onClick={() => setModal('final')}>Ganti dokumen final</Button> : null}
            >
              {ba.docMode === 'unggah' ? (
                <Stack gap="md">
                  {ba.clientNo && <Text fz="xs" c="slate.7">Nomor BA perusahaan: <Text span fw={700} c="slate.9">{ba.clientNo}</Text></Text>}
                  <Box>
                    <Group gap={6} mb={6}><Text fz={11} fw={600} c="slate.6">Saat diajukan</Text></Group>
                    <AttachmentList names={ba.docFiles ?? []} label="Dokumen BA" />
                  </Box>
                  {ba.docFinal?.length > 0 && (
                    <Box>
                      <Group gap={6} mb={6}><Text fz={11} fw={600} c="slate.6">Versi final</Text><Badge size="xs" color="green" variant="light" tt="none">Bertanda tangan lengkap</Badge></Group>
                      <AttachmentList names={ba.docFinal} label="Dokumen BA final" />
                    </Box>
                  )}
                </Stack>
              ) : (
                <Group justify="space-between" wrap="nowrap" p="sm" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                    <ThemeIcon variant="light" color="red" size={36} radius="md"><FilePdf size={18} /></ThemeIcon>
                    <Box style={{ minWidth: 0 }}>
                      <Text fz="sm" fw={600} c="slate.9" truncate>{ba.number.replace(/\//g, '-')}.pdf</Text>
                      <Text fz={11} c="slate.6">{approved ? 'Lengkap dengan persetujuan Chief Finance' : pending ? 'Draf: kolom penyetuju masih kosong' : 'Tidak berlaku'}</Text>
                    </Box>
                  </Group>
                  <Button variant="default" radius="md" size="sm" leftSection={<DownloadSimple size={16} />} onClick={() => downloadBa(ba, asset, aset.settings)}>Unduh PDF</Button>
                </Group>
              )}
            </Section>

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
        onClose={() => setModal(null)}
        size={460}
        icon={Check}
        title={`Setujui ${ba.number}?`}
        footer={<><Button variant="default" radius="md" onClick={() => setModal(null)}>Batal</Button><Button radius="md" onClick={approve}>Setujui</Button></>}
      >
        <Text fz="sm" c="slate.8">
          {t.journal
            ? `${asset.code} ${asset.name} dilepas dengan ${v.result >= 0 ? `laba ${rp(v.result)}` : ba.type === 'hibah' ? `beban sumbangan ${rp(v.nbv)}` : `rugi ${rp(-v.result)}`}. Jurnal dibuat tanggal ${formatDate(journalDate)}.`
            : `Lokasi ${asset.code} pindah ke ${ba.mutasi.location}${ba.mutasi.pic ? `, PIC ${ba.mutasi.pic}` : ''}.`}
        </Text>
      </FormModal>
      <FormModal
        opened={modal === 'final'}
        onClose={() => setModal(null)}
        size={480}
        icon={UploadSimple}
        title="Unggah dokumen final"
        subtitle="BA yang sudah ditandatangani semua pihak."
        footer={<><Button variant="default" radius="md" onClick={() => setModal(null)}>Batal</Button><Button radius="md" disabled={!finalFiles.length} onClick={uploadFinal}>Simpan</Button></>}
      >
        <DropField label="Berkas BA final" withAsterisk value={finalFiles} onChange={setFinalFiles} accept=".pdf,image/*" hint="PDF atau foto" />
      </FormModal>
      <ReasonModal opened={modal === 'reject'} onClose={() => setModal(null)} title={`Tolak ${ba.number}`} label="Alasan penolakan" confirmLabel="Tolak" onConfirm={reject} />
      <ReasonModal opened={modal === 'cancel'} onClose={() => setModal(null)} title={`Batalkan ${ba.number}`} label="Alasan pembatalan" confirmLabel="Batalkan pengajuan" onConfirm={cancel} />
    </>
  );
}
