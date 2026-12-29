// Detail aset: data, akun & penyusutan, jadwal per tahun, berita acara, dan jurnalnya.
import { useState } from 'react';
import AttachmentList from '@/pages/Pembelian/Attachments.jsx';
import { Box, Button, Card, Grid, Group, Menu, Progress, SimpleGrid, Stack, Table, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { Archive, Briefcase, Calculator, Camera, CaretDown, ClipboardText, Info, MapPin, Package, PencilSimple, Storefront, Tag } from '@/components/Icon.jsx';
import { BackLink, Callout, CardHead, CopyIcon, DataTable, DocNumber, EmptyState, Section, StatusPill } from '@/pages/Pembelian/components.jsx';
import { pendingApprover, roleLabel } from '@/pages/Pembelian/permissions.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import {
  accountLabel,
  ASSET_STATUS,
  BA_STATUS,
  BA_TYPES,
  CAN_ACTIVATE,
  CAN_REGISTER,
  CAN_SUBMIT_BA,
  can,
  categoryOf,
  LAST_RUN,
  methodLabel,
  monthLabel,
  SOURCES,
} from './data.js';
import { assetJournals, assetState, basOf as basFor, journalTotal, yearly } from './calc.js';
import { InfoGrid, num, openJournal, row, rp } from './ui.jsx';
import { vendorDetails } from './vendor.js';

export default function AsetDetail({ ctx, id }) {
  const { aset, contacts, purchaseVendors, role, go, onNavigate } = ctx;
  const a = aset.assets.find((x) => x.id === id);
  const [allJournals, setAllJournals] = useState(false);
  if (!a) {
    return (
      <>
        <BackLink label="Kembali ke daftar aset" onClick={() => go({ name: 'tab', tab: 'aktif' })} />
        <Card withBorder radius="lg" bg="white"><EmptyState icon={Briefcase} title="Aset tidak ditemukan" text="Mungkin sudah dihapus atau tautannya salah." /></Card>
      </>
    );
  }
  const st = assetState(a, aset.bas);
  const vendor = vendorDetails(a, contacts, purchaseVendors);
  const bas = basFor(aset.bas, a.id).sort((x, y) => (y.createdAt ?? '').localeCompare(x.createdAt ?? ''));
  const journals = assetJournals(a, aset.bas).reverse();
  const active = !!a.activatedAt;
  const canEditAccounts = active && st.posted.length === 0 && st.status !== 'dilepas' && can(CAN_ACTIVATE, role);
  const canBa = active && st.status !== 'dilepas' && !st.pending && can(CAN_SUBMIT_BA, role);

  // Aset yang belum aktif tetap mengutamakan aktivasi. Setelah itu, satu tombol utama
  // cukup untuk mengubah data; kedua alur BA tersedia di menu agar tidak bersaing dengannya.
  const canEdit = can(CAN_REGISTER, role);
  const canActivate = !active && can(CAN_ACTIVATE, role);
  const primary = canActivate
    ? <Button radius="md" onClick={() => go({ name: 'activate', id: a.id })}>Aktifkan aset</Button>
    : canEdit
      ? <Button radius="md" leftSection={<PencilSimple size={16} />} onClick={() => go({ name: 'edit', id: a.id })}>Ubah aset</Button>
      : null;
  const menu = [
    canBa && { label: 'Pindah lokasi / PIC', icon: MapPin, onClick: () => go({ name: 'ba-new', assetId: a.id, kind: 'mutasi' }) },
    canEditAccounts && { label: 'Ubah akun & penyusutan', icon: Calculator, onClick: () => go({ name: 'activate', id: a.id }) },
  ].filter(Boolean);

  const yrs = yearly(a);
  const through = st.disposal?.cutoff && st.disposal.cutoff < LAST_RUN ? st.disposal.cutoff : LAST_RUN;
  const shownJournals = allJournals ? journals : journals.slice(0, 6);

  return (
    <>
      <BackLink label="Kembali ke daftar aset" onClick={() => go({ name: 'tab', tab: st.status })} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon size={52} radius="md" color="primary.9"><Briefcase size={26} /></ThemeIcon>
            <Box style={{ minWidth: 0 }}>
              <Group gap="xs" wrap="wrap">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9">{a.code}</Title>
                <CopyIcon value={a.code} size={16} />
                <StatusPill map={ASSET_STATUS} status={st.status} />
              </Group>
              <Text fz="sm" c="slate.6">{a.name} · {categoryOf(a.category)?.label}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            {canActivate && canEdit && <Button radius="md" variant="default" leftSection={<PencilSimple size={16} />} onClick={() => go({ name: 'edit', id: a.id })}>Ubah aset</Button>}
            {primary}
            {st.pending && <Button radius="md" variant="default" onClick={() => go({ name: 'ba', id: st.pending.id })}>Lihat BA yang menunggu</Button>}
            {(menu.length > 0 || canBa) && (
              <Menu position="bottom-end" width={240} shadow="md" withinPortal>
                <Menu.Target>
                  <Button variant="default" radius="md" rightSection={<CaretDown size={14} />}>Aksi lainnya</Button>
                </Menu.Target>
                <Menu.Dropdown>
                  {menu.map((m) => <Menu.Item key={m.label} leftSection={<m.icon size={16} />} onClick={m.onClick}>{m.label}</Menu.Item>)}
                  {menu.length > 0 && canBa && <Menu.Divider />}
                  {canBa && <Menu.Item color="red" leftSection={<Archive size={16} />} onClick={() => go({ name: 'ba-new', assetId: a.id })}>Ajukan pelepasan aset</Menu.Item>}
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>
        </Group>
      </Card>

      {!active && (
        <Callout tone="wait" title="Menunggu aktivasi Accounting">
          {a.source === 'pembelian'
            ? 'Nilai perolehan sudah masuk pembukuan lewat Pembelian. Lengkapi lokasi aset, lalu aktifkan untuk mulai menghitung penyusutan. '
            : 'Aset sudah tercatat tapi belum masuk pembukuan. '}
          {can(CAN_ACTIVATE, role) ? 'Tentukan akun dan cara penyusutannya lewat tombol Aktifkan aset.' : `Anda melihat sebagai ${roleLabel(role)}; Accounting yang mengaktifkan.`}
        </Callout>
      )}
      {st.pending && (
        <Callout tone="wait" title={`Berita acara ${BA_TYPES[st.pending.type].label.toLowerCase()} menunggu ${roleLabel(pendingApprover(st.pending, 'assetBa'))}`}>
          {st.pending.number}. Selama menunggu, aset tidak bisa diajukan berita acara lain. Penyusutan tetap berjalan sampai BA disetujui.
        </Callout>
      )}
      {st.status === 'lunas' && (
        <Callout tone="info" title="Nilai buku sudah habis">Aset ini masih boleh dipakai. Saat dijual, rusak, atau dibuang, ajukan berita acara supaya keluar dari daftar aset.</Callout>
      )}
      {st.disposal && (
        <Callout tone="stop" title={`Dilepas: ${BA_TYPES[st.disposal.type].label.toLowerCase()}`}>
          Lewat <UnstyledButton onClick={() => go({ name: 'ba', id: st.disposal.id })}><Text span fz="xs" fw={700} c="primary.9">{st.disposal.number}</Text></UnstyledButton>, dijurnal {formatDate(st.disposal.journalDate)}. Penyusutan berhenti di {monthLabel(through)}.
        </Callout>
      )}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <PhotoCard asset={a} />

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Asal dan data perolehan aset">Informasi Umum</CardHead>
              </Box>
              <InfoGrid cells={[
                ['Kode aset', a.code],
                ['Kategori', categoryOf(a.category)?.label],
                ['Tgl perolehan', a.acqDate ? formatDate(a.acqDate) : null],
                ['Nilai perolehan', rp(a.cost)],
                ['Lokasi', a.location],
                ['Kondisi saat diperoleh', a.condition],
                ['Sumber', <>{SOURCES[a.source]?.label}{a.sourceRef && <Text fz={11} c="slate.6" fw={400}>
                  {a.purchaseInvoiceId ? <DocNumber onClick={() => { window.location.hash = `#pembelian/invoice/${a.purchaseInvoiceId}`; }}>{a.sourceRef}</DocNumber> : a.sourceRef}
                </Text>}</>],
                ['Penanggung jawab', a.pic],
                ['Dicatat oleh', a.createdBy?.split(' · ')[0]],
              ]} />
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Package} desc="Merek, model, nomor seri, dan masa garansi">Spesifikasi & Garansi</CardHead>
              </Box>
              <InfoGrid cells={[
                ['Merek', a.brand],
                ['Model / tipe', a.model],
                ['Nomor seri', a.serial],
                ['Garansi sampai', a.warrantyUntil ? formatDate(a.warrantyUntil) : null],
              ]} />
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Tag} desc="Pengelompokan dan keterangan tambahan">Tag dan Catatan</CardHead>
              </Box>
              <InfoGrid cols={1} cells={[
                ['Tag', a.tag],
                ['Catatan aset', a.note],
              ]} />
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc="Akun jurnal dan aturan penyusutan aset">Akun & penyusutan</CardHead>
              </Box>
              {active ? (
                <>
                  <Box px="lg" py="lg" bg="primary.0" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                    <SimpleGrid cols={{ base: 1, sm: a.dep.method === 'tidak' ? 1 : 2 }} spacing="lg">
                      <Box>
                        <Text fz="xs" fw={700} c="primary.9">{a.dep.method === 'tidak' ? 'Metode penyusutan' : 'Penyusutan per bulan'}</Text>
                        <Text fz={{ base: 24, sm: 28 }} fw={700} c="primary.9" lh={1.2} mt={4} style={num}>
                          {a.dep.method === 'tidak' ? 'Tidak disusutkan' : rp(st.schedule[0]?.amount)}
                        </Text>
                        {a.dep.method !== 'tidak' && <Text fz="xs" c="slate.7" mt={6}>Metode {methodLabel(a.dep.method).toLowerCase()}</Text>}
                      </Box>
                      {a.dep.method !== 'tidak' && (
                        <SimpleGrid cols={2} spacing="sm" style={{ alignContent: 'center' }}>
                          <Box>
                            <Text fz="xs" c="slate.7">Masa manfaat</Text>
                            <Text fz="sm" fw={700} c="slate.9">{a.dep.life} tahun</Text>
                          </Box>
                          <Box>
                            <Text fz="xs" c="slate.7">Mulai</Text>
                            <Text fz="sm" fw={700} c="slate.9">{monthLabel(a.dep.start)}</Text>
                          </Box>
                        </SimpleGrid>
                      )}
                    </SimpleGrid>
                  </Box>

                  <Box px="lg" py="md">
                    <Text fz="xs" fw={700} c="slate.7" mb="xs">Perolehan</Text>
                    <AccountLine label="Akun aset" value={accountLabel(a.accounts.asset)} />
                    {a.source === 'pembelian' ? (
                      <Text fz="xs" c="slate.6" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>Jurnal perolehan tercatat di Pembelian.</Text>
                    ) : (
                      <AccountLine label="Akun lawan" value={accountLabel(a.accounts.offset)} />
                    )}
                    <Text fz="xs" fw={700} c="slate.7" mt="lg" mb="xs">Penyusutan</Text>
                    <AccountLine label="Akumulasi penyusutan" value={accountLabel(a.accounts.accum)} />
                    <AccountLine label="Beban penyusutan" value={accountLabel(a.accounts.expense)} />
                  </Box>

                  <Box px="lg" py="md" bg="gray.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                      <Box>
                        <Text fz="xs" c="slate.7">Nilai sisa</Text>
                        <Text fz="sm" fw={700} c="slate.9" style={num}>{rp(a.dep.residual)}</Text>
                      </Box>
                      <Box>
                        <Text fz="xs" c="slate.7">Diaktifkan</Text>
                        <Text fz="sm" fw={700} c="slate.9">{formatDate(a.activatedAt)} · {a.activatedBy?.split(' · ')[0] ?? '–'}</Text>
                      </Box>
                    </SimpleGrid>
                    {a.dep.prior > 0 && <Text fz="xs" c="slate.7" mt="sm">Akumulasi sebelum dicatat: {rp(a.dep.prior)} per {formatDate(a.dep.recordDate)}</Text>}
                    <Text fz="xs" c="slate.6" mt="sm">
                      {st.posted.length > 0
                        ? 'Pengaturan terkunci karena penyusutan sudah dibukukan.'
                        : st.status === 'dilepas'
                          ? 'Pengaturan tidak dapat diubah setelah aset dilepas.'
                          : 'Accounting dapat mengubah akun dan metode sampai penyusutan pertama dibukukan.'}
                    </Text>
                  </Box>
                </>
              ) : (
                <Text fz="xs" c="slate.6" p="lg">{a.source === 'pembelian'
                  ? 'Nilai perolehan sudah dijurnal di Pembelian. Pilih akun aset dan penyusutan saat aktivasi; jurnal perolehan tidak dibuat ulang.'
                  : 'Belum ada akun. Jurnal dan penyusutan dimulai setelah aset diaktifkan.'}</Text>
              )}
            </Card>

            {active && yrs.length > 0 && (
              <Section divided flush icon={Calculator} title="Jadwal penyusutan" description={`Dibukukan otomatis tiap akhir bulan. Terakhir: ${st.lastPosted ? monthLabel(st.lastPosted) : 'belum ada'}`}>
                <DataTable bare minWidth={560} head={[{ label: 'Tahun' }, { label: 'Bulan', align: 'right' }, { label: 'Penyusutan', align: 'right' }, { label: 'Akumulasi akhir', align: 'right' }, { label: 'Nilai buku akhir', align: 'right' }, { label: 'Status' }]}>
                  {yrs.map((y) => {
                    const done = st.posted.filter((r) => r.ym.startsWith(y.year)).length;
                    const state = st.disposal && `${y.year}-12` > through && !done ? 'Dihentikan' : done === y.months ? 'Dibukukan' : done ? `${done} dari ${y.months} bulan` : 'Rencana';
                    return (
                      <Table.Tr key={y.year} style={{ opacity: state === 'Dihentikan' ? 0.5 : 1 }}>
                        <Table.Td fz="sm" fw={600}>{y.year}</Table.Td>
                        <Table.Td ta="right" fz="sm" style={num}>{y.months}</Table.Td>
                        <Table.Td ta="right" fz="sm" style={num}>{rp(y.amount)}</Table.Td>
                        <Table.Td ta="right" fz="sm" style={num}>{rp(y.accum)}</Table.Td>
                        <Table.Td ta="right" fz="sm" style={num}>{rp(y.nbv)}</Table.Td>
                        <Table.Td fz="xs" c={state === 'Dibukukan' ? 'green.8' : 'slate.7'}>{state}</Table.Td>
                      </Table.Tr>
                    );
                  })}
                </DataTable>
              </Section>
            )}

            <Section divided flush icon={ClipboardText} title="Berita acara" description="Pelepasan dan perpindahan aset ini">
              {bas.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">Belum ada berita acara.</Text>
              ) : (
                <DataTable bare minWidth={560} head={[{ label: 'Nomor' }, { label: 'Jenis' }, { label: 'Tgl kejadian' }, { label: 'Status' }]}>
                  {bas.map((b) => (
                    <Table.Tr key={b.id}>
                      <Table.Td><DocNumber onClick={() => go({ name: 'ba', id: b.id })}>{b.number}</DocNumber></Table.Td>
                      <Table.Td fz="sm">{BA_TYPES[b.type].label}</Table.Td>
                      <Table.Td fz="sm" style={num}>{formatDate(b.eventDate)}</Table.Td>
                      <Table.Td><StatusPill map={BA_STATUS} status={b.status} size="xs" approval={{ doc: b, kind: 'assetBa' }} /></Table.Td>
                    </Table.Tr>
                  ))}
                </DataTable>
              )}
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Storefront} desc="Pemasok tempat aset ini dibeli">Vendor</CardHead>
              </Box>
              <InfoGrid cols={1} cells={[
                ['Nama vendor', vendor.name],
                ['Telepon', vendor.phone],
                ['Email', vendor.email],
                ['Alamat', vendor.address],
              ]} />
              {vendor.contactId && <Box px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Button size="compact-sm" variant="subtle" onClick={() => onNavigate?.('kontak', { contactId: vendor.contactId })}>Lihat kontak</Button>
              </Box>}
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc={`Per akhir ${monthLabel(through)}`}>Nilai aset</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Nilai perolehan', rp(a.cost))}
                {row('Akumulasi penyusutan', active ? `-${rp(st.accum)}` : a.source === 'pembelian' ? rp(0) : '–')}
                {active && a.dep.method !== 'tidak' && (
                  <>
                    <Progress value={st.pct} size="sm" radius="xl" mt={4} aria-label="Bagian yang sudah disusutkan" />
                    <Text fz={11} c="slate.6">{st.pct}% sudah disusutkan</Text>
                  </>
                )}
                {st.status === 'aktif' && row('Penyusutan bulan ini', rp(st.monthly))}
                {st.status === 'aktif' && row('Sisa masa', `${st.monthsLeft} bulan`)}
              </Stack>
              <Group justify="space-between" px="lg" py="md" bg="primary.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)', borderRadius: '0 0 var(--mantine-radius-lg) var(--mantine-radius-lg)' }}>
                <Text fz="sm" fw={600} c="primary.9">{st.status === 'dilepas' ? 'Nilai buku saat dilepas' : 'Nilai buku'}</Text>
                <Text fz="lg" fw={700} c="primary.9" style={num}>{active || a.source === 'pembelian' ? rp(st.nbv) : '–'}</Text>
              </Group>
            </Card>

            <Section divided flush icon={Calculator} title="Jurnal aset" description={journals.length ? `${journals.length} jurnal, terbaru di atas` : undefined}>
              {journals.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">{active ? (a.migration ? 'Nilai perolehannya sudah tercatat lewat migrasi. Jurnal penyusutan menyusul.' : 'Belum ada jurnal.') : a.source === 'pembelian' ? 'Jurnal perolehan ada di Pembelian; jurnal penyusutan dimulai setelah aset diaktifkan.' : 'Jurnal dibuat setelah aset diaktifkan.'}</Text>
              ) : (
                <>
                  {shownJournals.map((j, i) => (
                    <UnstyledButton key={j.id} onClick={() => openJournal(j.id)} w="100%" px="lg" py="sm" style={{ borderTop: i ? '1px solid var(--mantine-color-gray-2)' : undefined }}>
                      <Group justify="space-between" wrap="nowrap" gap="sm" align="flex-start">
                        <Box style={{ minWidth: 0 }}>
                          <Text fz="xs" fw={600} c="slate.9" lineClamp={2}>{j.title}</Text>
                          <Text fz={11} c="slate.6">{formatDate(j.date)}</Text>
                        </Box>
                        <Text fz="xs" fw={700} c="slate.9" style={num}>{rp(journalTotal(j.lines))}</Text>
                      </Group>
                    </UnstyledButton>
                  ))}
                  {journals.length > 6 && (
                    <Box px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                      <Button size="compact-xs" variant="subtle" onClick={() => setAllJournals((v) => !v)}>{allJournals ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${journals.length})`}</Button>
                    </Box>
                  )}
                </>
              )}
            </Section>
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}

function AccountLine({ label, value }) {
  return (
    <Box py="sm" style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 34%) minmax(0, 1fr)', gap: 12, borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Text fz="xs" c="slate.7">{label}</Text>
      <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{value}</Text>
    </Box>
  );
}

// Foto & dokumen aset, sama dengan daftar lampiran di dokumen lain: lihat, unduh, bagikan.
// Berkas ditambah atau dihapus lewat form aset.
function PhotoCard({ asset }) {
  const files = asset.files ?? [];
  return (
    <Card withBorder radius="lg" padding={0} bg="white">
      <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <CardHead icon={Camera} desc="Foto aset, label nomor seri, garansi, atau manual">Foto & dokumen</CardHead>
      </Box>
      <Box p="lg">
        {files.length > 0 ? (
          <AttachmentList names={files} label={`${asset.code} · ${asset.name}`} />
        ) : (
          <Text fz="xs" c="slate.6">Belum ada foto atau dokumen.</Text>
        )}
      </Box>
    </Card>
  );
}
