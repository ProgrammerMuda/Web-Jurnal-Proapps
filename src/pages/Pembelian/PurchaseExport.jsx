import { Button, Menu } from '@mantine/core';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls } from '@/components/Icon.jsx';
import { exportPurchase } from './purchaseExport.js';

// meta juga memuat tab dan satuan baris untuk daftar Hutang Usaha.
export default function PurchaseExport({ kind, pb, documents, doc, meta, onPdf, onPdfSaved }) {
  const exportAs = (format) => exportPurchase({ kind, pb, documents, doc, meta, format });
  return (
    <Menu position="bottom-end" width={240} shadow="md" radius="md">
      <Menu.Target>
        <Button
          variant="default"
          radius="md"
          ml={doc ? undefined : 'auto'}
          disabled={documents?.length === 0}
          leftSection={<DownloadSimple size={16} />}
          rightSection={<CaretDown size={14} />}
        >
          Ekspor
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{doc ? doc.number : `Ekspor ${documents.length} ${meta?.unit ?? 'dokumen'} sesuai filter`}</Menu.Label>
        {(onPdf || documents || doc) && (
          <Menu.Item leftSection={<FilePdf size={18} />} onClick={onPdf ?? (() => { exportAs('pdf'); onPdfSaved?.(); })}>
            Dokumen PDF (.pdf)
          </Menu.Item>
        )}
        <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>
          Spreadsheet Excel (.xlsx)
        </Menu.Item>
        <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>
          Data CSV (.csv)
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
