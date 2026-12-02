// Kartu ringkasan di daftar Aset Tetap. Susunannya sama dengan Hutang Usaha dan Piutang Usaha:
// kartu komposisi yang bisa diklik untuk menyaring, di sebelah kartu pencocokan buku besar.
import { Badge, Box, Button, Card, Group, Progress, Stack, Text, UnstyledButton } from '@mantine/core';
import { CaretRight, CheckCircle, Warning } from '@/components/Icon.jsx';
import rowClasses from '@/components/overview.module.css';
import { accountHref } from '@/pages/LaporanKeuangan/StatementParts.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { TODAY } from '@/pages/Pembelian/data.js';
import { formatDate, rupiah } from '@/pages/Pembelian/utils.js';
import { CATEGORIES } from './data.js';

// Akun induk di buku besar: semua akun aset tetap dan semua akumulasinya.
export const ASSET_PARENT = '1-20000';
export const ACCUM_PARENT = '1-20100';

const tabular = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const COLORS = ['blue.6', 'teal.6', 'violet.6', 'orange.5', 'cyan.6', 'pink.5', 'lime.6', 'indigo.5', 'yellow.6'];
const colorOf = (cat) => COLORS[Math.max(0, CATEGORIES.findIndex((c) => c.value === cat)) % COLORS.length];

function CardHead({ title, text, right }) {
  return (
    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
      <Box style={{ minWidth: 0 }}>
        <Text fz="md" fw={600} c="slate.9" lh="24px">{title}</Text>
        <Text fz="sm" c="slate.6" lh="20px">{text}</Text>
      </Box>
      {right}
    </Group>
  );
}

// Nilai buku per kategori: bar bersegmen lalu satu baris per kategori yang bisa diklik.
export function CategoryCard({ items, active, onPick }) {
  const groups = CATEGORIES.map((c) => {
    const rows = items.filter((x) => x.a.category === c.value);
    return { ...c, color: colorOf(c.value), count: rows.length, amount: rows.reduce((n, x) => n + x.st.nbv, 0) };
  })
    .filter((g) => g.count > 0)
    .sort((x, y) => y.amount - x.amount);
  const total = groups.reduce((n, g) => n + g.amount, 0) || 1;
  return (
    <Card withBorder radius="lg" padding="lg" bg="white" h="100%">
      <CardHead
        title="Nilai buku per kategori"
        text="Aset di pembukuan, dikelompokkan menurut kategorinya"
        right={active && <Button variant="default" size="compact-sm" radius="xl" onClick={() => onPick(active)}>Hapus saringan</Button>}
      />
      <Progress.Root size={8} radius="xl" mt="lg" bg="gray.1">
        {groups.map((g) => g.amount > 0 && <Progress.Section key={g.value} value={(g.amount / total) * 100} color={g.color} />)}
      </Progress.Root>
      <Stack gap={2} mt="md">
        {groups.map((g) => {
          const dipilih = active === g.value;
          return (
            <UnstyledButton
              key={g.value}
              className={rowClasses.row}
              aria-pressed={dipilih}
              onClick={() => onPick(g.value)}
              px="sm"
              h={48}
              style={{ display: 'flex', alignItems: 'center', borderRadius: 'var(--mantine-radius-md)', background: dipilih ? 'var(--mantine-color-gray-1)' : undefined }}
            >
              <Group gap="sm" wrap="nowrap" w="100%">
                <Box w={8} h={8} style={{ borderRadius: 4, flexShrink: 0, background: `var(--mantine-color-${g.color.replace('.', '-')})` }} />
                {/* Dua baris supaya nama kategori tidak terpotong di kolom yang sempit. */}
                <Box style={{ flex: 1, minWidth: 0 }}>
                  <Text fz="sm" c="slate.9" lh="18px" truncate title={g.label}>{g.label}</Text>
                  <Text fz="xs" c="slate.6" lh="16px" style={tabular}>{g.count} aset · {Math.round((g.amount / total) * 100)}%</Text>
                </Box>
                <Text fz="sm" fw={500} c="slate.9" ta="right" style={tabular}>{rupiah(g.amount)}</Text>
              </Group>
            </UnstyledButton>
          );
        })}
      </Stack>
    </Card>
  );
}

// Daftar aset dibanding saldo akun Aktiva Tetap dan Akumulasi Penyusutan di buku besar.
export function GlCard({ cost, accum, ledgerCost, ledgerAccum, pendingCost }) {
  const nbv = cost - accum;
  const diff = Math.round(nbv - (ledgerCost - ledgerAccum));
  const cocok = diff === 0;
  const row = (label, value, tone) => (
    <Group justify="space-between" wrap="nowrap" h={32}>
      <Text fz="sm" c={tone ?? 'slate.6'} truncate title={label}>{label}</Text>
      <Text fz="sm" fw={500} c={tone ?? 'slate.9'} style={tabular}>{value}</Text>
    </Group>
  );
  return (
    <Card withBorder radius="lg" padding="lg" bg="white" h="100%">
      <CardHead
        title="Cocok dengan buku besar"
        text={`Per ${formatDate(TODAY)}`}
        right={
          <Button component="a" href={accountHref(ASSET_PARENT)} variant="default" size="compact-sm" radius="xl" rightSection={<CaretRight size={12} />}>
            Buku besar
          </Button>
        }
      />
      <Group gap="sm" mt="lg" align="center" wrap="nowrap">
        <Text fz={24} fw={600} lh="32px" c="slate.9" style={{ ...tabular, letterSpacing: '-0.01em' }}>{rupiah(nbv)}</Text>
        <Badge
          size="md"
          radius="xl"
          variant="light"
          color={cocok ? 'green' : 'red'}
          tt="none"
          fw={500}
          leftSection={cocok ? <CheckCircle size={12} /> : <Warning size={12} />}
          style={{ boxShadow: `0 0 0 1px var(--mantine-color-${cocok ? 'green' : 'red'}-2)` }}
        >
          {cocok ? 'Cocok' : 'Ada selisih'}
        </Badge>
      </Group>
      <Text fz="sm" c="slate.6">Nilai buku menurut daftar aset</Text>
      <Box mt="md" pt="xs" style={{ borderTop: '0.5px solid var(--mantine-color-gray-3)' }}>
        {row('Nilai perolehan per aset', rupiah(cost))}
        {row(`Saldo Aktiva Tetap (${ASSET_PARENT})`, rupiah(ledgerCost))}
        {row('Akumulasi per aset', rupiah(accum))}
        {row(`Saldo Akumulasi (${ACCUM_PARENT})`, rupiah(ledgerAccum))}
        {!cocok && row('Selisih nilai buku', rupiah(diff), 'red.8')}
      </Box>
      {!cocok && (
        <Box mt="sm">
          <Callout tone={pendingCost && Math.round(pendingCost + diff) === 0 ? 'warn' : 'stop'} title="Daftar aset tidak sama dengan buku besar">
            {pendingCost > 0
              ? `Aset dari Pembelian senilai ${rupiah(pendingCost)} sudah dijurnal lewat faktur tetapi belum diaktifkan, jadi belum dihitung di daftar. `
              : ''}
            Periksa jurnal akun {ASSET_PARENT} dan {ACCUM_PARENT} untuk transaksi di luar modul Aset Tetap.
          </Callout>
        </Box>
      )}
    </Card>
  );
}
