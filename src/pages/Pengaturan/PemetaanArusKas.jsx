import { PageIntro } from '@/components/common.jsx';
import { Money } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { useState } from 'react';
import { Button, Divider, Group, Card, SimpleGrid, Select, Stack, Text } from '@mantine/core';
import { fromAccounts } from '@/pages/DaftarAkun/accounts.js';
import { accountsByCode } from '../LaporanKeuangan/ledger.js';
import { cashOptions } from '../LaporanKeuangan/cashFlow.js';

const accounts = fromAccounts(() => Object.values(accountsByCode).filter((a) => a.category !== 'Kas & Bank'));
const options = { in: cashOptions(true), out: cashOptions(false) };
const caption = (code) => code + ' · ' + accountsByCode[code]?.name;

export default function PemetaanArusKas() {
  const { companySettings, setCompanySettings } = useData();
  const settings = companySettings.cashFlow || {};
  const onSave = (cashFlow) => {
    setCompanySettings((prev) => ({ ...prev, cashFlow }));
    toast('Pengaturan arus kas disimpan.');
  };
  const onClose = () => {
    setDraft(settings);
    setCode(null);
  };
  const [draft, setDraft] = useState(settings);
  const [code, setCode] = useState(null);
  const rules = draft.rules || {};
  const mapped = Object.keys(rules).filter((c) => rules[c].in || rules[c].out);
  function update(direction, value) {
    const next = { ...rules, [code]: { ...rules[code], [direction]: value } };
    if (!next[code].in && !next[code].out) delete next[code];
    setDraft({ ...draft, rules: next });
  }
  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <PageIntro
        icon={Money}
        title="Pemetaan Arus Kas"
        description="Atur kapan dana Midtrans diakui dan tentukan pos penerimaan serta pembayaran per akun."
      />
      <Card withBorder radius="lg" padding="lg" bg="white">
        <Stack gap="md">
          <Select
            label="Pengakuan kas Midtrans"
            allowDeselect={false}
            value={draft.midtrans || 'settlement'}
            data={[
              { value: 'settlement', label: 'Saat dana masuk ke bank site' },
              { value: 'receipt', label: 'Saat Midtrans menerima pembayaran' },
            ]}
            onChange={(midtrans) => setDraft({ ...draft, midtrans })}
          />
          <Text size="sm" c="dimmed">
            {draft.midtrans === 'receipt'
              ? 'Saldo Midtrans termasuk kas. Pemindahan ke bank site dihitung sebagai transfer internal.'
              : 'Dana yang masih di Midtrans dikeluarkan dari saldo kas laporan sampai ada jurnal settlement ke bank site.'}
          </Text>
          <Divider />
          <Stack gap={4}>
            <Text fw={700}>Pemetaan akun</Text>
            <Text size="sm" c="dimmed">
              Pilih akun lawan kas atau bank. Kosongkan pos untuk mengikuti klasifikasi otomatis.
            </Text>
          </Stack>
          <Select
            label="Akun"
            searchable
            clearable
            placeholder="Cari kode atau nama akun"
            nothingFoundMessage="Akun tidak ditemukan"
            data={accounts.map((a) => ({ value: a.code, label: caption(a.code) }))}
            value={code}
            onChange={setCode}
          />
          {code && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              {['in', 'out'].map((d) => (
                <Select
                  key={code + d}
                  label={d === 'in' ? 'Pos penerimaan' : 'Pos pembayaran'}
                  placeholder="Otomatis"
                  searchable
                  clearable
                  nothingFoundMessage="Pos tidak ditemukan"
                  value={rules[code]?.[d] || null}
                  data={options[d]}
                  onChange={(v) => update(d, v)}
                />
              ))}
            </SimpleGrid>
          )}
          {mapped.length > 0 && (
            <Stack gap="xs">
              <Text size="sm" fw={600}>
                Pemetaan khusus ({mapped.length})
              </Text>
              {mapped.map((c) => (
                <Group key={c} justify="space-between" wrap="nowrap">
                  <div>
                    <Text size="sm" fw={600}>
                      {caption(c)}
                    </Text>
                    {['in', 'out'].map(
                      (d) =>
                        rules[c][d] && (
                          <Text key={d} size="sm" c="dimmed">
                            {d === 'in' ? 'Masuk' : 'Keluar'} ·{' '}
                            {options[d].find((x) => x.value === rules[c][d])?.label}
                          </Text>
                        ),
                    )}
                  </div>
                  <Button variant="subtle" size="xs" onClick={() => setCode(c)}>
                    Ubah
                  </Button>
                </Group>
              ))}
            </Stack>
          )}
          <Divider />
          <Text size="sm" c="dimmed">
            Pengaturan berlaku untuk semua periode laporan di browser ini. Jurnal sumber tetap sama.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Batal
            </Button>
            <Button onClick={() => onSave(draft)}>Simpan pengaturan</Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  );
}
