import { useToday } from '@/lib/today.js';
import {
  ActionIcon,
  AppShell,
  Avatar,
  Box,
  Group,
  Menu,
  Overlay,
  Select,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure, useLocalStorage, useMediaQuery } from '@mantine/hooks';
import { Bell, Buildings, CalendarBlank, CaretDown, Check, Plus, Scales, SidebarSimple } from '@/components/Icon.jsx';
import { openSite, SITE, siteName, SITES } from '@/lib/site.js';
import { EntityContext } from '@/lib/entity.js';
import Sidebar from './Sidebar.jsx';
import { FOOTER_HEIGHT, HEADER_HEIGHT } from './constants.js';
import { useData } from '@/lib/store.jsx';
import { roles } from '@/pages/Pembelian/data.js';
import { PROAPPS } from '@/pages/Migrasi/store.js';

// Pengalih peran prototipe. Tempatnya di kaki aplikasi, bukan melayang di atas halaman:
// perannya berlaku untuk seluruh aplikasi, dan di halaman panjang tombol melayang itu
// menutupi isian terakhir. Peran disimpan di store, jadi pilihannya ikut ke semua modul.
function RoleSwitch() {
  const { pbRole, setPbRole } = useData();
  return (
    <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
      <Text fz="xs" c="slate.6" visibleFrom="sm">Lihat sebagai</Text>
      <Select
        size="xs"
        radius="md"
        w={{ base: '100%', sm: 190 }}
        allowDeselect={false}
        aria-label="Lihat sebagai"
        leftSection={<Scales size={14} />}
        // Tim ProApps bukan pengguna klien, jadi tidak ikut daftar peran yang dipakai otorisasi.
        data={[...roles.map((r) => ({ value: r.value, label: r.label })), { value: PROAPPS, label: 'Tim ProApps' }]}
        value={pbRole}
        onChange={setPbRole}
        comboboxProps={{ position: 'top' }}
      />
    </Group>
  );
}

// "Rab, 4 Nov 2026"
const headerDate = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default function AppLayout({ title, section, activeKey, onNavigate, children }) {
  const today = useToday();
  const [entity, setEntity] = useLocalStorage({
    key: 'proapps.reportEntity',
    defaultValue: 'commercial',
    getInitialValueInEffect: false,
  });
  const [collapsed, { toggle }] = useDisclosure(false);
  // Di layar sempit sidebar jadi laci: tertutup secara bawaan, dibuka lewat tombol di header,
  // dan menutup sendiri setelah menu dipilih atau area di luarnya disentuh.
  const [mobileOpen, mobile] = useDisclosure(false);
  const isMobile = useMediaQuery('(max-width: 47.99em)');
  const navigate = (...args) => {
    mobile.close();
    onNavigate?.(...args);
  };

  return (
    <AppShell
      layout="alt"
      header={{ height: HEADER_HEIGHT }}
      navbar={{ width: { base: 280, sm: collapsed ? 64 : 248 }, breakpoint: 'sm', collapsed: { mobile: !mobileOpen } }}
      footer={{ height: FOOTER_HEIGHT }}
      padding={0}
      bg="slate.0"
    >
      <AppShell.Header withBorder bg="white">
        <Group h="100%" px="lg" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <ActionIcon
              hiddenFrom="sm"
              size="lg"
              radius="md"
              variant="default"
              aria-label="Buka menu"
              onClick={mobile.open}
            >
              <SidebarSimple size={18} />
            </ActionIcon>
            <Box>
              <Text
                fz={10}
                fw={600}
                c="slate.5"
                tt="uppercase"
                lh={1.2}
                style={{ letterSpacing: 1 }}
              >
                {section}
              </Text>
              <Text fw={700} fz="md" c="slate.9" lh={1.3}>
                {title}
              </Text>
            </Box>
          </Group>

          <Group gap="clamp(8px, 2vw, 16px)" wrap="nowrap">
            <Menu withinPortal position="bottom-end">
              <Menu.Target>
                <UnstyledButton aria-label={`Site: ${siteName}`}>
                  <Group gap={6} wrap="nowrap">
                    <Buildings size={16} color="var(--mantine-color-slate-6)" />
                    <Text fz="xs" fw={600} c="slate.7" visibleFrom="sm" style={{ whiteSpace: 'nowrap' }}>{siteName}</Text>
                    <CaretDown size={12} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Pindah site</Menu.Label>
                {SITES.map((s) => (
                  <Menu.Item key={s.value} rightSection={s.value === SITE && <Check size={14} weight="bold" />} onClick={() => s.value !== SITE && openSite(s.value)}>{s.label}</Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
            <Menu withinPortal>
              <Menu.Target>
                <UnstyledButton>
                  <Group gap={4}>
                    <Text fz="xs" fw={600} c="slate.7">
                      ID
                    </Text>
                    <CaretDown size={12} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item>ID</Menu.Item>
                <Menu.Item>EN</Menu.Item>
              </Menu.Dropdown>
            </Menu>

            <Group gap={6} wrap="nowrap" visibleFrom="sm">
              <CalendarBlank size={16} color="var(--mantine-color-slate-6)" />
              <Text fz="xs" fw={500} c="slate.7">
                {headerDate.format(new Date(`${today}T00:00:00Z`))}
              </Text>
            </Group>

            <ActionIcon size="lg" radius="md" aria-label="Buat baru">
              <Plus size={18} />
            </ActionIcon>
            <ActionIcon size="lg" radius="md" variant="default" aria-label="Notifikasi">
              <Bell size={18} />
            </ActionIcon>

            <Menu withinPortal position="bottom-end">
              <Menu.Target>
                <UnstyledButton>
                  <Group gap="xs" wrap="nowrap">
                    <Avatar size={28} radius="sm" color="primary" variant="light">
                      F
                    </Avatar>
                    <Text fz="sm" fw={600} c="slate.8" visibleFrom="sm">
                      Finance
                    </Text>
                    <CaretDown size={12} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item>Profil</Menu.Item>
                <Menu.Item c="red">Keluar</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar withBorder>
        <Sidebar
          collapsed={isMobile ? false : collapsed}
          onToggle={isMobile ? mobile.close : toggle}
          activeKey={activeKey}
          onNavigate={navigate}
        />
      </AppShell.Navbar>

      {mobileOpen && (
        <Overlay hiddenFrom="sm" fixed zIndex={99} backgroundOpacity={0.3} onClick={mobile.close} />
      )}

      <AppShell.Main>
        <EntityContext.Provider value={entity}>{children}</EntityContext.Provider>
      </AppShell.Main>

      <AppShell.Footer withBorder bg="white">
        <Group h="100%" px={{ base: 'xs', sm: 'lg' }} justify="space-between" wrap="nowrap">
          <Text fz="xs" c="slate.6" visibleFrom="lg">
            © 2026{' '}
            <Text span fw={700} inherit>
              ProApps
            </Text>{' '}
            · Jurnal Accounting
          </Text>
          <Group gap={{ base: 'xs', sm: 'lg' }} wrap="nowrap" justify="flex-end" flex={1} miw={0}>
            <Group gap="xs" wrap="nowrap" miw={0}>
              <Text fz="xs" c="slate.6" visibleFrom="sm">Jenis entitas</Text>
              <Select
                size="xs"
                radius="md"
                w={{ base: '100%', sm: 150 }}
                allowDeselect={false}
                aria-label="Jenis entitas"
                leftSection={<Buildings size={14} />}
                data={[
                  { value: 'commercial', label: 'Komersial' },
                  { value: 'nonprofit', label: 'Nirlaba' },
                ]}
                value={entity}
                onChange={setEntity}
                comboboxProps={{ position: 'top' }}
              />
            </Group>
            <RoleSwitch />
          </Group>
        </Group>
      </AppShell.Footer>
    </AppShell>
  );
}
