import { Button, Menu } from '@mantine/core';
import { CaretDown, DownloadSimple, FilePdf, FileXls } from './Icon.jsx';
import { downloadJournal } from '@/pages/DaftarAkun/transactionExport.js';

export default function JournalExport(props) {
  return (
    <Menu position="bottom-end" width={240} shadow="md" radius="md">
      <Menu.Target>
        <Button variant="default" radius="md" disabled={!props.rows.length}
          leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>
          Ekspor
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{props.acc ? 'Ekspor sesuai filter' : 'Pilih format ekspor'}</Menu.Label>
        <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => downloadJournal('pdf', props)}>Dokumen PDF (.pdf)</Menu.Item>
        <Menu.Item leftSection={<FileXls size={18} />} onClick={() => downloadJournal('xlsx', props)}>Spreadsheet Excel (.xlsx)</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
