import { useState } from 'react';
import {
  Badge,
  Button,
  Group,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { MagnifyingGlass, PencilSimple, Percent, Trash } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { FormModal, PageIntro } from '@/components/common.jsx';
import ImportModal from '@/components/ImportModal.jsx';
import { useData } from '@/lib/store.jsx';
import { accounts, fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { DataTable, RowMenu, Section } from '@/pages/Pembelian/components.jsx';
import { AddMenu } from '@/pages/Produk/components.jsx';
import { rupiah } from '@/pages/Penjualan/utils.js';

import { dppFactor, dppLabel, initialTaxes, taxAmount } from '../Pembelian/itemTaxes.js';
import { TAX_EFFECTS, taxImport } from './settingsImport.js';

const blank = {
  name: '',
  rate: '',
  effect: 'add',
  dpp: null,
  salesAccount: null,
  purchaseAccount: null,
  active: true,
};
const accountOptions = fromAccounts(() => accounts
  .filter((a) => !parentCodes.has(a.code))
  .map((a) => ({ value: a.code, label: a.code + ' · ' + a.name })));
const accountNames = fromAccounts(() => new Map(accounts.map((a) => [a.code, a.name])));
const rateLabel = (rate) => rate.toLocaleString('id-ID', { maximumFractionDigits: 4 }) + '%';
const taxRateLabel = (tax) => rateLabel(tax.rate) + (tax.dpp ? ' · ' + dppLabel(tax) : '');

function TaxForm({ initial, taxes, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const set = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  const name = form.name.trim();
  const nameError = !name
    ? 'Isi nama pajak.'
    : taxes.some((t) => t.id !== initial.id && t.name.toLowerCase() === name.toLowerCase()) &&
      'Nama pajak ini sudah digunakan.';
  const rateValid =
    typeof form.rate === 'number' &&
    Number.isFinite(form.rate) &&
    form.rate >= 0 &&
    form.rate <= 100;
  const otherDpp = form.dpp != null;
  const whole = (v) => typeof v === 'number' && Number.isInteger(v) && v > 0;
  const dppError = otherDpp
    ? !whole(form.dpp.num) || !whole(form.dpp.den)
      ? 'Isi pengali DPP dengan bilangan bulat lebih dari 0.'
      : form.dpp.num > form.dpp.den && 'Pembilang tidak boleh lebih besar dari penyebut.'
    : false;
  const canSave = !nameError && rateValid && !dppError && Object.hasOwn(TAX_EFFECTS, form.effect);
  const exampleBase = 1000000;
  const exampleDpp = otherDpp && !dppError ? Math.round(exampleBase * dppFactor(form)) : exampleBase;
  const exampleTax = rateValid && !dppError ? taxAmount(exampleBase, form) : 0;
  const add = form.effect === 'add';
  const setDpp = (key, value) => set('dpp', { ...form.dpp, [key]: value === '' ? '' : Number(value) });

  function submit(event) {
    event.preventDefault();
    if (!canSave) return;
    onSave({ ...form, id: initial.id ?? crypto.randomUUID(), name });
  }

  return (
    <FormModal
      opened
      onClose={onClose}
      icon={Percent}
      title={initial.id ? 'Ubah pajak' : 'Tambah pajak'}
      subtitle="Tarif, pengaruh pada tagihan, dan akun pajak"
      footer={
        <>
          {initial.id && (
            <Switch
              mr="auto"
              label="Pajak aktif"
              checked={form.active}
              onChange={(e) => set('active', e.currentTarget.checked)}
            />
          )}
          <Button radius="md" variant="default" onClick={onClose}>
            Batal
          </Button>
          <Button radius="md" type="submit" form="parameter-pajak-form" disabled={!canSave}>
            Simpan pajak
          </Button>
        </>
      }
    >
      <form id="parameter-pajak-form" noValidate onSubmit={submit}>
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              data-autofocus
              label="Nama pajak"
              required
              placeholder="Mis. Pajak reklame"
              value={form.name}
              onChange={(e) => set('name', e.currentTarget.value)}
              error={form.name !== '' && nameError}
            />
            <NumberField
              label="Tarif"
              placeholder="Mis. 2,5"
              required
              unit="%"
              hideControls
              decimalSeparator=","
              decimalScale={4}
              min={0}
              max={100}
              clampBehavior="none"
              value={form.rate}
              onChange={(v) => set('rate', v)}
              error={form.rate !== '' && !rateValid && 'Isi tarif antara 0 dan 100%.'}
            />
          </SimpleGrid>
          <Radio.Group
            label="Dampak ke tagihan"
            required
            value={form.effect}
            onChange={(v) => set('effect', v)}
          >
            <Group mt="xs">
              {Object.entries(TAX_EFFECTS).map(([key, label]) => (
                <Radio key={key} value={key} label={label} />
              ))}
            </Group>
          </Radio.Group>
          <Stack gap={6}>
            <Radio.Group
              label="Dasar pengenaan pajak (DPP)"
              required
              value={otherDpp ? 'other' : 'full'}
              onChange={(v) => set('dpp', v === 'other' ? { num: 11, den: 12 } : null)}
            >
              <Group mt="xs">
                <Radio value="full" label="Harga penuh" />
                <Radio value="other" label="Nilai lain" />
              </Group>
            </Radio.Group>
            {otherDpp && (
              <>
                <Group gap="xs" wrap="nowrap" align="center">
                  <NumberField
                    aria-label="Pembilang pengali DPP"
                    w={88}
                    hideControls
                    allowDecimal={false}
                    min={1}
                    value={form.dpp.num}
                    onChange={(v) => setDpp('num', v)}
                    error={!!dppError}
                  />
                  <Text size="sm" c="slate.6">/</Text>
                  <NumberField
                    aria-label="Penyebut pengali DPP"
                    w={88}
                    hideControls
                    allowDecimal={false}
                    min={1}
                    value={form.dpp.den}
                    onChange={(v) => setDpp('den', v)}
                    error={!!dppError}
                  />
                </Group>
                <Text size="xs" c={dppError ? 'red.7' : 'slate.6'}>
                  {dppError || `DPP = harga × ${form.dpp.num}/${form.dpp.den}. Mis. PPN 12% atas DPP 11/12, atau PPh 21 bukan pegawai atas DPP 50/100.`}
                </Text>
              </>
            )}
          </Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {[
              ['salesAccount', 'Akun pajak penjualan (opsional)'],
              ['purchaseAccount', 'Akun pajak pembelian (opsional)'],
            ].map(([key, label]) => (
              <Select
                key={key}
                label={label}
                searchable
                clearable
                placeholder="Pilih akun"
                data={accountOptions}
                value={form[key]}
                onChange={(v) => set(key, v)}
                nothingFoundMessage="Akun tidak ditemukan"
              />
            ))}
          </SimpleGrid>
          {rateValid && !dppError && (
            <Text size="sm" bg="slate.0" p="sm">
              Contoh tagihan {rupiah(exampleBase)}
              <br />
              {otherDpp && (
                <>
                  DPP nilai lain ({form.dpp.num}/{form.dpp.den}) {rupiah(exampleDpp)}
                  <br />
                </>
              )}
              {rateLabel(form.rate)} × {otherDpp ? 'DPP' : 'harga'} = {add ? '+' : '−'}{rupiah(exampleTax)}
              <br />
              Total <strong>{rupiah(exampleBase + (add ? exampleTax : -exampleTax))}</strong>
            </Text>
          )}
        </Stack>
      </form>
    </FormModal>
  );
}

export default function ParameterPajak() {
  const { companySettings, setCompanySettings } = useData();
  const taxes = companySettings.taxes ?? initialTaxes;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [importSpec, setImportSpec] = useState(null);
  const search = query.trim().toLowerCase().replaceAll(',', '.');
  const visible = taxes.filter((t) =>
    (t.name + ' ' + taxRateLabel(t)).toLowerCase().replaceAll(',', '.').includes(search),
  );
  function save(tax) {
    setCompanySettings((previous) => {
      const list = previous.taxes ?? initialTaxes;
      return {
        ...previous,
        taxes: list.some((t) => t.id === tax.id)
          ? list.map((t) => (t.id === tax.id ? tax : t))
          : [...list, tax],
      };
    });
    setEditing(null);
    notifications.show({ message: 'Parameter pajak disimpan.', color: 'green' });
  }
  function saveImport(records) {
    setCompanySettings((previous) => ({ ...previous, taxes: [...(previous.taxes ?? initialTaxes), ...records] }));
    setImportSpec(null);
    notifications.show({ message: `${records.length} pajak ditambahkan.`, color: 'green' });
  }
  function remove(tax) {
    setCompanySettings((previous) => ({
      ...previous,
      taxes: (previous.taxes ?? initialTaxes).filter((item) => item.id !== tax.id),
    }));
    setDeleting(null);
    notifications.show({ message: 'Parameter pajak dihapus.', color: 'green' });
  }
  return (
    <Stack p="lg" gap="lg" maw={1440} mx="auto">
      {importSpec && <ImportModal spec={importSpec} onClose={() => setImportSpec(null)} onSave={saveImport} />}
      <PageIntro
        icon={Percent}
        title="Parameter Pajak"
        description="Atur tarif, pengaruh pajak pada total tagihan, dan akun untuk penjualan serta pembelian."
        actions={
          <AddMenu addLabel="Tambah pajak" importLabel="Impor pajak" onAdd={() => setEditing(blank)} onImport={() => setImportSpec(taxImport({ taxes, accountOptions }))} />
        }
      />
      <Section
        divided
        flush
        title="Daftar pajak"
        right={
          <TextInput
            aria-label="Cari pajak"
            placeholder="Cari nama atau tarif"
            leftSection={<MagnifyingGlass size={16} />}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        }
      >
        <DataTable
          bare
          minWidth={880}
          head={[
            { label: 'Nama pajak' },
            { label: 'Tarif', align: 'right' },
            { label: 'Dampak ke tagihan' },
            { label: 'Akun penjualan' },
            { label: 'Akun pembelian' },
            { label: 'Status' },
            { label: 'Aksi', align: 'right' },
          ]}
          empty={
            !visible.length && (
              <Text p="lg" size="sm">
                Pajak tidak ditemukan.
              </Text>
            )
          }
        >
          {visible.map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td>
                <Text size="sm" fw={600}>
                  {t.name}
                </Text>
              </Table.Td>
              <Table.Td ta="right">{taxRateLabel(t)}</Table.Td>
              <Table.Td>{TAX_EFFECTS[t.effect]}</Table.Td>
              {[t.salesAccount, t.purchaseAccount].map((code, i) => (
                <Table.Td key={i}>
                  {code ? (
                    <>
                      <Text size="sm">{accountNames.get(code) ?? code}</Text>
                      <Text size="xs" c="dimmed">
                        {code}
                      </Text>
                    </>
                  ) : (
                    '—'
                  )}
                </Table.Td>
              ))}
              <Table.Td>
                <Badge variant="light" color={t.active ? 'green' : 'gray'} tt="none">
                  {t.active ? 'Aktif' : 'Tidak aktif'}
                </Badge>
              </Table.Td>
              <Table.Td ta="right">
                <RowMenu
                  label={t.name}
                  items={[
                    { label: 'Ubah', icon: PencilSimple, onClick: () => setEditing(t) },
                    { label: 'Hapus', icon: Trash, color: 'red', onClick: () => setDeleting(t) },
                  ]}
                />
              </Table.Td>
            </Table.Tr>
          ))}
        </DataTable>
      </Section>
      {editing && (
        <TaxForm initial={editing} taxes={taxes} onSave={save} onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <FormModal
          opened
          onClose={() => setDeleting(null)}
          title="Hapus pajak?"
          icon={Trash}
          size={460}
          footer={
            <>
              <Button variant="default" data-autofocus onClick={() => setDeleting(null)}>
                Batal
              </Button>
              <Button color="red" onClick={() => remove(deleting)}>
                Hapus pajak
              </Button>
            </>
          }
        >
          <Text size="sm">
            <strong>{deleting.name}</strong> akan dihapus dari daftar parameter pajak.
          </Text>
        </FormModal>
      )}
    </Stack>
  );
}
