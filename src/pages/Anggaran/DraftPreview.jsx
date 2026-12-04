import { Button, Table, Text } from '@mantine/core';
import { Fragment, useState } from 'react';
import { accountsByCode, PL_SECTIONS } from '@/pages/LaporanKeuangan/ledger.js';
import { MONTHS_SHORT, monthlyTotals, sectionOf, sum } from './budget.js';
import s from './anggaran.module.css';

const number = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = (value) => `${value < 0 ? '-' : ''}Rp ${number.format(Math.abs(value || 0))}`;

export default function DraftPreview({ lines, hasActive, status }) {
  const [openCodes, setOpenCodes] = useState(() => new Set());
  const toggleAccount = (code) => setOpenCodes((current) => {
    const next = new Set(current);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return next;
  });
  const totals = monthlyTotals(lines, {});
  const yearTotal = (key) => sum(totals[key].plan);
  const sections = PL_SECTIONS.map((section) => ({
    ...section,
    codes: Object.keys(lines).filter((code) => sectionOf(code)?.key === section.key).sort(),
  })).filter((section) => section.codes.length);
  const accountCount = sections.reduce((count, section) => count + section.codes.length, 0);

  return (
    <section className={s.draftPreview} aria-labelledby="draft-preview-title">
      <div className={s.draftPreviewHeader}>
        <div>
          <Text id="draft-preview-title" fw={700} fz="md" c="slate.9">
            {hasActive ? 'Pratinjau revisi anggaran' : 'Pratinjau anggaran'}
          </Text>
          <Text fz="sm" c="slate.6" mt={2}>
            {status === 'diajukan'
              ? 'Angka yang diajukan untuk disetujui. Buka akun untuk melihat rincian per bulan.'
              : 'Angka dalam draf. Buka akun untuk melihat rincian per bulan.'}
          </Text>
        </div>
        <Text fz="sm" c="slate.6">{accountCount} akun</Text>
      </div>

      <div className={s.draftPreviewMetrics}>
        {[
          ['Target pendapatan setahun', yearTotal('pendapatan')],
          ['Batas beban setahun', yearTotal('beban')],
          ['Laba bersih setahun', yearTotal('laba')],
        ].map(([label, value], index) => (
          <div className={s.draftPreviewMetric} data-result={index === 2 ? 'true' : undefined} key={label}>
            <Text fz="xs" fw={600} c="slate.7">{label}</Text>
            <Text fz="lg" fw={700} c={value < 0 ? 'red.8' : 'slate.9'} className={s.draftPreviewValue} title={currency(value)}>{currency(value)}</Text>
          </div>
        ))}
      </div>

      {accountCount === 0 ? (
        <Text fz="sm" c="slate.6" px="lg" py="xl">Belum ada akun dalam draf anggaran ini.</Text>
      ) : (
        <div className={s.draftPreviewTable}>
          <Table fz="sm" verticalSpacing="sm" horizontalSpacing="lg">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Akun</Table.Th>
                <Table.Th ta="right">Anggaran setahun</Table.Th>
                <Table.Th ta="right">Rincian</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sections.map((section) => (
                <Fragment key={section.key}>
                  <Table.Tr className={s.draftPreviewSection}>
                    <Table.Td fw={700}>{section.label}</Table.Td>
                    <Table.Td ta="right" fw={700} className={s.draftPreviewNumber}>
                      {currency(section.codes.reduce((total, code) => total + sum(lines[code]), 0))}
                    </Table.Td>
                    <Table.Td />
                  </Table.Tr>
                  {section.codes.map((code) => {
                    const open = openCodes.has(code);
                    const name = accountsByCode[code]?.name ?? code;
                    return (
                      <Fragment key={code}>
                        <Table.Tr>
                          <Table.Td>
                            <span className={s.draftPreviewAccountCode}>{code}</span>
                            <span>{name}</span>
                          </Table.Td>
                          <Table.Td ta="right" fw={600} className={s.draftPreviewNumber}>{currency(sum(lines[code]))}</Table.Td>
                          <Table.Td ta="right">
                            <Button
                              variant="subtle"
                              size="compact-sm"
                              aria-expanded={open}
                              onClick={() => toggleAccount(code)}
                            >
                              {open ? 'Tutup rincian' : 'Lihat per bulan'}
                            </Button>
                          </Table.Td>
                        </Table.Tr>
                        {open && (
                          <Table.Tr>
                            <Table.Td colSpan={3} className={s.draftPreviewExpanded}>
                              <div className={s.draftPreviewMonths} aria-label={`Anggaran ${name} per bulan`}>
                                {MONTHS_SHORT.map((month, index) => (
                                  <div className={s.draftPreviewMonth} key={month}>
                                    <Text fz="xs" c="slate.6">{month}</Text>
                                    <Text fz="sm" fw={600} className={s.draftPreviewNumber}>{currency(lines[code]?.[index])}</Text>
                                  </div>
                                ))}
                              </div>
                            </Table.Td>
                          </Table.Tr>
                        )}
                      </Fragment>
                    );
                  })}
                </Fragment>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      )}
    </section>
  );
}
