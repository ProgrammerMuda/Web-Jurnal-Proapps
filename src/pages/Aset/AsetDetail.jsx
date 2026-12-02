// Detail aset: data, akun & penyusutan, jadwal per tahun, berita acara, dan jurnalnya.
import { useState } from 'react';
import { ActionIcon, Box, Button, Card, Grid, Group, Menu, Progress, Stack, Table, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { Briefcase, Calculator, ClipboardText, DotsThreeVertical, Info, PencilSimple, Plus } from '@/components/Icon.jsx';
import { BackLink, Callout, CardHead, CopyIcon, DataTable, DocNumber, EmptyState, Section, StatusPill } from '@/pages/Pembelian/components.jsx';
import { roleLabel } from '@/pages/Pembelian/permissions.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import {
  accountLabel,
  ASSET_STATUS,
  BA_STATUS,
  BA_TYPES,
  CAN_ACTIVATE,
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

export default function AsetDetail({ ctx, id }) {
  const { aset, role, go } = ctx;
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
  const bas = basFor(aset.bas, a.id).sort((x, y) => (y.createdAt ?? '').localeCompare(x.createdAt ?? ''));
  const journals = assetJournals(a, aset.bas).reverse();
  const active = !!a.activatedAt;
  const canEditAccounts = active && st.posted.length === 0 && st.status !== 'dilepas' && can(CAN_ACTIVATE, role);
  const canBa = active && st.status !== 'dilepas' && !st.pending && can(CAN_SUBMIT_BA, role);

  let primary = null;
  if (!active && can(CAN_ACTIVATE, role)) primary = <Button radius="md" onClick={() => go({ name: 'activate', id: a.id })}>Aktifkan aset</Button>;
  else if (canBa) primary = <Button radius="md" leftSection={<Plus size={16} />} onClick={() => go({ name: 'ba-new', assetId: a.id })}>Ajukan berita acara</Button>;
  else if (st.pending) primary = <Button radius="md" variant="default" onClick={() => go({ name: 'ba', id: st.pending.id })}>Lihat BA yang menunggu</Button>;
  const menu = [canEditAccounts && { label: 'Ubah akun & penyusutan', icon: PencilSimple, onClick: () => go({ name: 'activate', id: a.id }) }].filter(Boolean);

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
            {primary}
            {menu.length > 0 && (
              <Menu position="bottom-end" width={240} shadow="md" withinPortal>
                <Menu.Target>
                  <ActionIcon variant="default" size={36} radius="md" aria-label="Aksi lainnya"><DotsThreeVertical size={18} /></ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {menu.map((m) => <Menu.Item key={m.label} leftSection={<m.icon size={16} />} onClick={m.onClick}>{m.label}</Menu.Item>)}
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>
        </Group>
      </Card>

      {!active && (
        <Callout tone="wait" title="Menunggu aktivasi Accounting">
          Aset sudah tercatat tapi belum masuk pembukuan. {can(CAN_ACTIVATE, role) ? 'Tentukan akun dan cara penyusutannya lewat tombol Aktifkan aset.' : `Anda melihat sebagai ${roleLabel(role)}; Accounting yang mengaktifkan.`}
        </Callout>
      )}
      {st.pending && (
        <Callout tone="wait" title={`Berita acara ${BA_TYPES[st.pending.type].label.toLowerCase()} menunggu Chief Finance`}>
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
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Asal, tempat, dan spesifikasinya">Informasi aset</CardHead>
              </Box>
              <InfoGrid
                cols={3}
                cells={[
                  ['Asal', <>{SOURCES[a.source]?.label}{a.sourceRef && <Text fz={11} c="slate.6" fw={400}>{a.sourceRef}</Text>}</>],
                  ['Tanggal perolehan', formatDate(a.acqDate)],
                  ['Vendor', a.vendorName],
                  ['Lokasi', a.location],
                  ['Penanggung jawab', a.pic],
                  ['Kondisi', a.condition],
                  ['Merek / tipe', [a.brand, a.model].filter(Boolean).join(' ')],
                  ['Nomor seri', a.serial],
                  ['Dicatat oleh', a.createdBy?.split(' · ')[0]],
                ]}
              />
              {a.note && <Text fz="xs" c="slate.7" px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>{a.note}</Text>}
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc={canEditAccounts ? 'Masih bisa diubah sampai penyusutan pertama dibukukan' : active ? 'Terkunci: penyusutan sudah dibukukan' : 'Diisi saat aset diaktifkan'}>Akun & penyusutan</CardHead>
              </Box>
              {active ? (
                <InfoGrid
                  cells={[
                    ['Akun aset', accountLabel(a.accounts.asset)],
                    a.source !== 'pembelian' && ['Akun lawan', accountLabel(a.accounts.offset)],
                    ['Akumulasi penyusutan', accountLabel(a.accounts.accum)],
                    ['Beban penyusutan', accountLabel(a.accounts.expense)],
                    ['Metode', methodLabel(a.dep.method)],
                    a.dep.method !== 'tidak' && ['Masa manfaat', `${a.dep.life} tahun · nilai sisa ${rp(a.dep.residual)}`],
                    a.dep.method !== 'tidak' && ['Mulai disusutkan', monthLabel(a.dep.start)],
                    a.dep.prior > 0 && ['Akumulasi sebelum dicatat', `${rp(a.dep.prior)} per ${formatDate(a.dep.recordDate)}`],
                    ['Diaktifkan', `${formatDate(a.activatedAt)} · ${a.activatedBy?.split(' · ')[0] ?? '–'}`],
                  ]}
                />
              ) : (
                <Text fz="xs" c="slate.6" p="lg">Belum ada akun. Jurnal dan penyusutan dimulai setelah aset diaktifkan.</Text>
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
                <CardHead icon={Calculator} desc={`Per akhir ${monthLabel(through)}`}>Nilai aset</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Nilai perolehan', rp(a.cost))}
                {row('Akumulasi penyusutan', active ? `-${rp(st.accum)}` : '–')}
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
                <Text fz="lg" fw={700} c="primary.9" style={num}>{active ? rp(st.nbv) : '–'}</Text>
              </Group>
            </Card>

            <Section divided flush icon={Calculator} title="Jurnal aset" description={journals.length ? `${journals.length} jurnal, terbaru di atas` : undefined}>
              {journals.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">{active ? 'Belum ada jurnal.' : 'Jurnal dibuat setelah aset diaktifkan.'}</Text>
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
