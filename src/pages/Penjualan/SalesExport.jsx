import { Button, Menu } from '@mantine/core';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls } from '@/components/Icon.jsx';
import { saveBlob } from '@/lib/pdf.js';
import { returnPdfBlob } from './salesItemPdf.js';
import { exportSalesDocument, salesDocument } from './salesExport.js';
import { exportSalesList } from './salesListExport.js';

export function SalesExportItems({ onPdf, ...props }) {
  const download = (format) => props.documents ? exportSalesList(props, format) : exportSalesDocument(props, format);
  function downloadReturn() {
    const model = salesDocument(props);
    saveBlob(returnPdfBlob(model), model.number.replaceAll('/', '-') + '.pdf');
  }
  const pdf = props.documents ? () => download('pdf') : props.kind === 'return' ? downloadReturn : onPdf;
  return (
    <>
      {pdf && <Menu.Item leftSection={<FilePdf size={18} />} onClick={pdf}>Dokumen PDF (.pdf)</Menu.Item>}
      <Menu.Item leftSection={<FileXls size={18} />} onClick={() => download('xlsx')}>Spreadsheet Excel (.xlsx)</Menu.Item>
      <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => download('csv')}>Data CSV (.csv)</Menu.Item>
    </>
  );
}

export default function SalesExport(props) {
  const unit = props.kind === 'receivableCustomer' ? 'pelanggan' : props.kind === 'receivableInvoice' ? 'faktur' : 'dokumen';
  return (
    <Menu position="bottom-end" width={240} shadow="md" radius="md">
      <Menu.Target>
        <Button variant="default" radius="md" ml={props.documents ? 'auto' : undefined} disabled={props.documents?.length === 0}
          leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>
          Ekspor
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{props.documents ? `${props.documents.length} ${unit} sesuai filter` : 'Pilih format ekspor'}</Menu.Label>
        <SalesExportItems {...props} />
      </Menu.Dropdown>
    </Menu>
  );
}
