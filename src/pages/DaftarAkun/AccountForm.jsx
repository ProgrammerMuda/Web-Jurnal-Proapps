// Form Tambah Akun. Isinya mengikuti jurnal.proapps.id/general-journal/add-account: identitas,
// hierarki, hak akses, pratinjau saldo, dan daftar kesiapan. Aturannya sama dengan impor Excel
// (accountRules.js).
import { Alert, Box, Button, Checkbox, Grid, Group, MultiSelect, Progress, Radio, Select, SimpleGrid, Stack, Text, TextInput, Textarea, ThemeIcon } from '@mantine/core';
import { useMemo, useState } from 'react';
import { FormModal, blockedProps } from '@/components/common.jsx';
import { ArrowCounterClockwise, Check, FileText, Info, Key, Plus, TreeStructure, UserCheck, UsersThree } from '@/components/Icon.jsx';
import { keyOf } from '@/lib/importSheet.js';
import { useData } from '@/lib/store.jsx';
import { roles } from '@/pages/Pembelian/data.js';
import { accountCategories, accounts, childrenByCode } from './accounts.js';
import { activeTaxes, categories, CODE, MAX_LEVEL, normalOf, parentBlocker, toAccount } from './accountRules.js';

const QUICK = [
  { label: 'Rekening Bank Operasional', name: 'Bank Operasional', category: 'Kas & Bank' },
  { label: 'Kas Kecil (Petty Cash)', name: 'Kas Kecil Operasional', category: 'Kas & Bank' },
  { label: 'Piutang Usaha Pelanggan', name: 'Piutang Usaha Pelanggan', category: 'Akun Piutang' },
  { label: 'Akumulasi Penyusutan (Kontra)', name: 'Akumulasi Penyusutan', category: 'Aktiva Tetap', contra: true },
  { label: 'Pendapatan Penjualan / Jasa', name: 'Pendapatan Jasa Operasional', category: 'Pendapatan' },
  { label: 'Beban Operasional Harian', name: 'Beban Operasional Harian', category: 'Beban' },
];
const TYPES = [
  { value: 'single', label: 'Akun Mandiri', text: 'Berdiri sendiri untuk pencatatan transaksi langsung tanpa ikatan induk atau anak.' },
  { value: 'sub', label: 'Sub Akun (Turunan)', text: 'Menginduk di bawah akun utama untuk memecah rincian saldo secara spesifik.' },
  { value: 'header', label: 'Akun Induk (Header)', text: 'Merangkum akumulasi saldo dari beberapa sub-akun di bawahnya pada laporan.' },
];
const ACCESS = [
  { value: 'all', label: 'Semua Pengguna', icon: UsersThree, text: 'Seluruh staf keuangan dan pengguna aktif di entitas ini dapat menggunakan akun ini.' },
  { value: 'users', label: 'Pengguna Spesifik', icon: UserCheck, text: 'Batasi akun hanya untuk personel tertentu yang dipilih satu per satu.' },
  { value: 'roles', label: 'Role Otorisasi Tertentu', icon: Key, text: 'Izinkan akses berdasarkan jabatan atau peran, misalnya hanya Accounting dan Finance.' },
];
const userOptions = roles.map((r) => ({ value: r.person.name, label: `${r.person.name} · ${r.person.title}` }));
const roleOptions = roles.map((r) => ({ value: r.value, label: r.label }));
const labelOf = (list, value) => list.find((x) => x.value === value).label;
const optionOf = (a) => ({ value: a.code, label: `${a.code} · ${a.name}` });
const card = { border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' };

const EMPTY = { category: null, code: '', name: '', contra: false, tax: null, description: '', type: 'single', parent: null, children: [], access: 'all', users: [], roles: [] };

// Nomor berikutnya sesudah nomor terbesar di kategorinya. Kosong bila sudah mentok di 99999.
function nextCode(category) {
  const taken = new Set(accounts.map((a) => a.code));
  const prefix = categories[category][1];
  const last = accounts
    .filter((a) => a.category === category && a.code[0] === prefix)
    .reduce((max, a) => Math.max(max, Number(a.code.match(/^\d-(\d{5})$/)?.[1] ?? 0)), 10000 - 1);
  for (let n = last + 1; n <= 99999; n += 1) if (!taken.has(`${prefix}-${n}`)) return `${prefix}-${n}`;
  return '';
}

function hierarchy() {
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const kids = childrenByCode();
  const levelOf = (code) => {
    let level = 0;
    for (let a = byCode.get(code); a; a = byCode.get(a.parent)) level += 1;
    return level;
  };
  const depthOf = (code) => 1 + Math.max(0, ...(kids.get(code) ?? []).map((k) => depthOf(k.code)));
  return { levelOf, depthOf };
}

function Section({ icon: Icon, title, text, children }) {
  return (
    <Box p="md" style={card}>
      <Group gap="sm" wrap="nowrap" mb="md">
        <ThemeIcon variant="light" bg="primary.0" c="primary.9" size={32} radius="md"><Icon size={18} /></ThemeIcon>
        <Box>
          <Text fz="sm" fw={700} c="slate.9">{title}</Text>
          <Text fz="xs" c="slate.6">{text}</Text>
        </Box>
      </Group>
      <Stack gap="md">{children}</Stack>
    </Box>
  );
}

function Choices({ label, options, value, onChange }) {
  return (
    <Radio.Group aria-label={label} value={value} onChange={onChange}>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
        {options.map((o) => (
          <Radio.Card
            key={o.value}
            value={o.value}
            radius="md"
            p="sm"
            bg={value === o.value ? 'primary.0' : 'white'}
            style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch', borderColor: `var(--mantine-color-${value === o.value ? 'primary-9' : 'gray-3'})` }}
          >
            <Group justify="space-between" mb={6}>
              <Radio.Indicator size="sm" />
              {o.icon && <o.icon size={16} color="var(--mantine-color-slate-6)" />}
            </Group>
            <Text fz="xs" fw={700} c="slate.9">{o.label}</Text>
            <Text fz={11} c="slate.6" mt={2}>{o.text}</Text>
          </Radio.Card>
        ))}
      </SimpleGrid>
    </Radio.Group>
  );
}

function Line({ label, children }) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <Text fz="xs" c="slate.6" w={92} style={{ flexShrink: 0 }}>{label}</Text>
      <Text fz="xs" fw={600} c="slate.9" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</Text>
    </Group>
  );
}

function Tree({ parent, items }) {
  return (
    <Box p="sm" bg="slate.0" style={card}>
      <Text fz={11} fw={600} c="slate.6" mb={6}>Susunan akun</Text>
      <Text fz="xs" fw={600} c="slate.9">{parent}</Text>
      {items.map((t) => (
        <Text key={t} fz="xs" c="slate.8" mt={4} ml={6} pl="sm" style={{ borderLeft: '2px solid var(--mantine-color-gray-4)' }}>{t}</Text>
      ))}
    </Box>
  );
}

export default function AccountForm({ onClose, onSave }) {
  const data = useData();
  const [form, setForm] = useState(EMPTY);
  const [typedCode, setTypedCode] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const taxes = activeTaxes(data.companySettings.taxes);

  // Induk dan sub-akun harus satu kategori, jadi pilihannya dikosongkan saat kategori berganti.
  const pickCategory = (category, extra = {}) => {
    const auto = extra.auto || !typedCode;
    if (auto) setTypedCode(false);
    set({ category, parent: null, children: [], ...(auto && { code: category ? nextCode(category) : '' }), ...extra.patch });
  };
  const quick = (q) => pickCategory(q.category, { auto: true, patch: { name: q.name, contra: !!q.contra } });
  const reset = () => {
    setForm(EMPTY);
    setTypedCode(false);
    setSubmitted(false);
  };

  const blockOf = useMemo(() => parentBlocker(data), [data]);
  const { parents, children } = useMemo(() => {
    if (!form.category) return { parents: [], children: [] };
    const { levelOf, depthOf } = hierarchy();
    const same = accounts.filter((a) => a.category === form.category);
    return {
      parents: same.filter((a) => levelOf(a.code) < MAX_LEVEL && !blockOf(a)).map(optionOf),
      // Akun terkunci adalah akun standar sistem, jadi susunannya tidak diubah.
      children: same.filter((a) => !a.parent && !a.locked && depthOf(a.code) < MAX_LEVEL).map(optionOf),
    };
  }, [form.category, blockOf]);

  const code = form.code.trim();
  const name = form.name.replace(/\s+/g, ' ').trim();
  const prefix = form.category && categories[form.category][1];
  const sameCode = accounts.find((a) => keyOf(a.code) === keyOf(code));
  const sameName = accounts.find((a) => keyOf(a.name) === keyOf(name));
  const issues = {
    category: !form.category && 'Pilih kategori akun',
    code:
      (!code && 'Kode akun wajib diisi') ||
      (!CODE.test(code) && 'Format kode X-XXXXX, atau 4 sampai 50 angka') ||
      (prefix && code[0] !== prefix && `Kode untuk ${form.category} harus diawali ${prefix}`) ||
      (sameCode && `Kode sudah dipakai ${sameCode.name}`),
    name:
      (!name && 'Nama akun wajib diisi') ||
      (name.length < 3 && 'Nama akun minimal 3 karakter') ||
      (sameName && `Nama sudah dipakai akun ${sameName.code}`),
    parent: form.type === 'sub' && !form.parent && 'Pilih akun induknya',
    access:
      (form.access === 'users' && !form.users.length && 'Pilih minimal satu pengguna') ||
      (form.access === 'roles' && !form.roles.length && 'Pilih minimal satu role'),
  };
  // Kolom yang belum diisi baru ditandai setelah Simpan ditekan; isian yang salah langsung ditandai.
  const show = (key, filled) => (submitted || filled ? issues[key] || null : null);
  const checks = [
    { label: 'Kategori akun sudah dipilih', ok: !issues.category },
    { label: 'Kode akun unik sudah diisi', ok: !issues.code },
    { label: 'Nama akun sudah diisi (minimal 3 karakter)', ok: !issues.name },
    { label: 'Hierarki dan hak akses sudah lengkap', ok: !issues.parent && !issues.access },
  ];
  const ready = checks.filter((c) => c.ok).length;
  const normal = normalOf(form.category, form.contra);
  const titled = `${code || 'Kode baru'} · ${name || 'Akun baru'}`;
  const isHeader = form.type === 'header';

  const save = () => {
    const access = form.access === 'users' ? { users: form.users } : form.access === 'roles' ? { roles: form.roles } : null;
    onSave(
      toAccount({
        code,
        name,
        category: form.category,
        contra: form.contra,
        tax: isHeader ? null : form.tax,
        description: form.description.trim(),
        parent: form.type === 'sub' ? form.parent : null,
        header: isHeader,
        access,
      }),
      isHeader ? Object.fromEntries(form.children.map((c) => [c, code])) : {},
    );
  };

  return (
    <FormModal
      opened
      onClose={onClose}
      size={1100}
      icon={Plus}
      title="Tambah Akun"
      subtitle="Tambahkan akun baru ke Bagan Akun dengan saldo normal, hierarki, dan hak aksesnya"
      footer={
        <>
          <Button variant="subtle" color="slate" radius="md" mr="auto" leftSection={<ArrowCounterClockwise size={16} />} onClick={reset}>Reset Formulir</Button>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          <Button radius="md" leftSection={<Check size={16} />} onClick={save} {...blockedProps(ready < checks.length, () => setSubmitted(true))}>Simpan Akun</Button>
        </>
      }
    >
      <Grid gap="md">
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack gap="md">
            <Section icon={FileText} title="Identitas & Klasifikasi Akun" text="Kategori, kode, nama, dan sifat saldo akun">
              <Box p="sm" bg="slate.0" style={{ ...card, borderStyle: 'dashed' }}>
                <Text fz="xs" fw={700} c="slate.9" mb="xs">Template cepat akun umum (klik untuk isi otomatis)</Text>
                <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }} spacing="xs">
                  {QUICK.map((q) => (
                    <Button key={q.label} variant="default" size="xs" radius="md" justify="flex-start" fw={600} fz={11} px="xs" title={q.label} onClick={() => quick(q)}>
                      {q.label}
                    </Button>
                  ))}
                </SimpleGrid>
              </Box>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                <Select
                  label="Kategori Akun"
                  description="Menentukan posisi laporan dan awalan kode"
                  placeholder="Pilih kategori akun"
                  withAsterisk
                  radius="md"
                  searchable
                  data={accountCategories.map((c) => ({ value: c, label: `${categories[c][1]}-XXXXX · ${c}` }))}
                  value={form.category}
                  onChange={(v) => pickCategory(v)}
                  error={show('category')}
                />
                <TextInput
                  label="Kode Akun (COA)"
                  description="Nomor unik di Buku Besar. Terisi otomatis, boleh diganti"
                  placeholder="Contoh: 1-10001"
                  withAsterisk
                  radius="md"
                  maxLength={50}
                  value={form.code}
                  onChange={(e) => {
                    setTypedCode(!!e.currentTarget.value);
                    set({ code: e.currentTarget.value });
                  }}
                  error={show('code', !!code)}
                />
              </SimpleGrid>
              <TextInput
                label="Nama Akun"
                description="Gunakan nama yang spesifik dan mudah dikenali tim operasional maupun akuntan"
                placeholder="Contoh: Bank Operasional Utama, Kas Kecil Kantor, Beban Sewa Gedung"
                withAsterisk
                radius="md"
                maxLength={255}
                value={form.name}
                onChange={(e) => set({ name: e.currentTarget.value })}
                error={show('name', name.length >= 3)}
              />
              <Checkbox
                label="Akun Kontra"
                description="Membalik saldo normal kategorinya, misalnya akumulasi penyusutan"
                checked={form.contra}
                onChange={(e) => set({ contra: e.currentTarget.checked })}
              />
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                <Select
                  label="Pajak Default Terkait"
                  description={isHeader ? 'Akun induk tidak dipakai bertransaksi, jadi tanpa pajak' : 'Opsional. Pajak bawaan saat akun dipakai di transaksi'}
                  placeholder="Tanpa pajak default"
                  radius="md"
                  clearable
                  disabled={isHeader || !taxes.length}
                  data={taxes}
                  value={isHeader ? null : form.tax}
                  onChange={(tax) => set({ tax })}
                />
                <TextInput
                  label="Tujuan Laporan Keuangan"
                  description="Ditentukan otomatis dari kategori akun"
                  radius="md"
                  readOnly
                  variant="filled"
                  value={!prefix ? '—' : prefix <= '3' ? 'Laporan Posisi Keuangan (Neraca)' : 'Laporan Laba Rugi'}
                />
              </SimpleGrid>
              <Textarea
                label="Deskripsi & Kebijakan Penggunaan Akun"
                description={`Opsional. ${form.description.length}/500 karakter`}
                placeholder="Contoh: Khusus untuk menampung penerimaan pembayaran proyek dan operasional kantor pusat"
                radius="md"
                autosize
                minRows={2}
                maxLength={500}
                value={form.description}
                onChange={(e) => set({ description: e.currentTarget.value })}
              />
            </Section>

            <Section icon={TreeStructure} title="Struktur & Hierarki Bagan Akun" text="Akun berdiri mandiri, menjadi sub-akun, atau menjadi akun induk">
              <Choices label="Tipe akun" options={TYPES} value={form.type} onChange={(type) => set({ type })} />
              {form.type === 'sub' && (
                <>
                  <Select
                    label="Akun Induk"
                    description="Saldo akun ini ikut dijumlahkan ke induknya. Akun yang sudah punya transaksi atau dipakai di pengaturan tidak bisa menjadi induk"
                    placeholder={form.category ? 'Cari dan pilih akun induk' : 'Pilih kategori akun lebih dulu'}
                    withAsterisk
                    radius="md"
                    searchable
                    clearable
                    disabled={!form.category}
                    nothingFoundMessage="Tidak ada akun yang bisa menjadi induk di kategori ini"
                    data={parents}
                    value={form.parent}
                    onChange={(parent) => set({ parent })}
                    error={show('parent')}
                  />
                  {form.parent && <Tree parent={labelOf(parents, form.parent)} items={[titled]} />}
                </>
              )}
              {isHeader && (
                <>
                  <MultiSelect
                    label="Tautkan Sub-akun yang Sudah Ada"
                    description="Opsional, bisa ditambahkan nanti. Hanya akun tanpa induk di kategori yang sama dan tidak terkunci"
                    placeholder={!form.category ? 'Pilih kategori akun lebih dulu' : form.children.length ? '' : 'Cari dan pilih sub-akun'}
                    radius="md"
                    searchable
                    clearable
                    disabled={!form.category}
                    nothingFoundMessage="Tidak ada akun yang bisa ditautkan di kategori ini"
                    data={children}
                    value={form.children}
                    onChange={(list) => set({ children: list })}
                  />
                  <Tree parent={titled} items={form.children.length ? form.children.map((c) => labelOf(children, c)) : ['Sub-akun bisa ditambahkan nanti']} />
                </>
              )}
            </Section>

            <Section icon={UsersThree} title="Hak Akses & Otorisasi Pengguna" text="Siapa saja yang boleh memakai akun ini saat membuat jurnal">
              <Choices label="Hak akses" options={ACCESS} value={form.access} onChange={(access) => set({ access })} />
              {form.access !== 'all' && form.type === 'sub' && (
                <Alert variant="light" color="orange" radius="md" icon={<Info size={16} />} title="Saldo tetap masuk ke akun induk" p="sm">
                  <Text fz="xs" c="slate.8">Total akun induk tetap menyertakan saldo akun ini, jadi pengguna yang melihat induknya bisa melihat total gabungan.</Text>
                </Alert>
              )}
              {form.access === 'users' && (
                <MultiSelect label="Pengguna yang Diizinkan" placeholder={form.users.length ? '' : 'Cari nama pengguna'} withAsterisk radius="md" searchable clearable data={userOptions} value={form.users} onChange={(users) => set({ users })} error={show('access')} />
              )}
              {form.access === 'roles' && (
                <MultiSelect label="Role yang Diizinkan" placeholder={form.roles.length ? '' : 'Pilih satu atau lebih role'} withAsterisk radius="md" searchable clearable data={roleOptions} value={form.roles} onChange={(list) => set({ roles: list })} error={show('access')} />
              )}
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="md" style={{ position: 'sticky', top: 0 }}>
            <Box p="md" style={card}>
              <Text fz="sm" fw={700} c="slate.9" mb="sm">Pratinjau & Simulasi Saldo</Text>
              <Stack gap={8}>
                <Line label="Kode">{code || '—'}</Line>
                <Line label="Nama">{name || 'Belum diisi'}</Line>
                <Line label="Kategori">{form.category ?? 'Belum dipilih'}</Line>
                <Line label="Tipe">{labelOf(TYPES, form.type)}</Line>
                <Line label="Saldo normal">{!form.category ? '—' : normal === 'debit' ? 'Debit' : 'Kredit'}</Line>
                <Line label="Akses">{labelOf(ACCESS, form.access)}</Line>
                {form.tax && !isHeader && <Line label="Pajak">{form.tax}</Line>}
              </Stack>
              {form.category && (
                <Box mt="md" pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                  <Text fz={11} fw={600} c="slate.6" mb={8}>Saat dicatat di jurnal</Text>
                  {['debit', 'kredit'].map((side) => (
                    <Group key={side} justify="space-between" mb={4}>
                      <Text fz="xs" c="slate.8">Di-{side}</Text>
                      <Text fz="xs" fw={700} c={side === normal ? 'primary.9' : 'slate.6'}>{side === normal ? 'Saldo bertambah ↑' : 'Saldo berkurang ↓'}</Text>
                    </Group>
                  ))}
                </Box>
              )}
            </Box>
            <Box p="md" style={card}>
              <Group justify="space-between" mb="xs">
                <Text fz="sm" fw={700} c="slate.9">Kesiapan Akun</Text>
                <Text fz="xs" fw={700} c="slate.7">{ready}/{checks.length}</Text>
              </Group>
              <Progress value={(ready / checks.length) * 100} size="xs" color={ready === checks.length ? 'green' : 'primary.9'} mb="sm" aria-label="Kesiapan akun" />
              <Stack gap={8}>
                {checks.map((c) => (
                  <Group key={c.label} gap="xs" wrap="nowrap">
                    <ThemeIcon size={16} radius="xl" color={c.ok ? 'green' : 'gray.3'}>{c.ok ? <Check size={10} /> : <span />}</ThemeIcon>
                    <Text fz="xs" c={c.ok ? 'slate.9' : 'slate.6'}>{c.label}</Text>
                  </Group>
                ))}
              </Stack>
            </Box>
          </Stack>
        </Grid.Col>
      </Grid>
    </FormModal>
  );
}
