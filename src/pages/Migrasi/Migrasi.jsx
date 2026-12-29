// Migrasi Data: memindahkan data dari aplikasi lama ke Jurnal ProApps. Satu submit, satu migrasi bernomor.
import { Box } from '@mantine/core';
import { useLayoutEffect } from 'react';
import { useData } from '@/lib/store.jsx';
import Detail from './Detail.jsx';
import { EDITABLE, statusOf } from './engine.js';
import Form from './Form.jsx';
import { KINDS } from './kinds.js';
import Guide from './Guide.jsx';
import Home from './Home.jsx';
import { setMaster } from './master.js';
import { useView } from './routes.js';
import { actAs, canWork, roleFrom, useMigrasi } from './store.js';

export default function Migrasi() {
  const list = useMigrasi();
  const view = useView();
  const data = useData();
  setMaster(data);
  const role = roleFrom(data.pbRole);
  useLayoutEffect(() => actAs(role), [role]);
  const m = list.find((x) => x.id === view.id);
  const form = canWork(role) && (view.name === 'baru' || (view.name === 'file' && m && EDITABLE.includes(statusOf(list, m))));
  return (
    <Box p="lg">
      {form ? <Form key={view.id ?? `baru-${view.kind}`} list={list} m={m} start={KINDS.find((k) => k.key === view.kind)?.key} /> : m ? <Detail key={m.id} list={list} m={m} role={role} /> : view.name === 'urutan' || !list.length ? <Guide list={list} role={role} /> : <Home list={list} role={role} />}
    </Box>
  );
}
