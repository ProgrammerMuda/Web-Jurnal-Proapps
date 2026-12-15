import { Badge, Box, Card, Group, SimpleGrid, Text, ThemeIcon, Title } from '@mantine/core';
import { Calculator, Info } from '@/components/Icon.jsx';
import {
  CardHead,
  CopyDetailLink,
  DocumentTypeLabel,
  DataTable,
  Section,
} from '../Pembelian/components.jsx';
import { formatHash } from './routes.js';
import { formatDate, rupiah } from './utils.js';

export function SalesItems({ title, description, icon, count, children }) {
  return (
    <Section
      divided
      flush
      icon={icon}
      title={title}
      description={description}
      right={
        <Badge size="sm" radius="sm" variant="light" color="slate" tt="none">
          {count} item
        </Badge>
      }
    >
      <DataTable
        bare
        minWidth={650}
        head={[
          { label: 'No', w: 40 },
          { label: 'Produk / jasa' },
          { label: 'Qty', align: 'right' },
          { label: 'Harga satuan', align: 'right' },
          { label: 'Pajak' },
          { label: 'Total', align: 'right' },
        ]}
      >
        {children}
      </DataTable>
    </Section>
  );
}

export function SummaryRow({ label, value, strong, color }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs" py={4}>
      <Text fz={strong ? 'sm' : 'xs'} fw={strong ? 700 : 400} c={strong ? 'slate.9' : 'slate.7'}>
        {label}
      </Text>
      <Text fz={strong ? 'sm' : 'xs'} fw={700} ta="right" c={color ?? 'slate.9'}>
        {value}
      </Text>
    </Group>
  );
}

export function PriceBreakdown({ totals: t }) {
  return (
    <>
      <SummaryRow label="Subtotal" value={rupiah(t.subtotal)} />
      {t.discount > 0 && (
        <SummaryRow label="Diskon" value={'−' + rupiah(t.discount)} color="red.7" />
      )}
      {t.taxRows.map((tax) => (
        <SummaryRow
          key={tax.label}
          label={tax.label}
          value={(tax.effect === 'add' ? '+' : '−') + rupiah(tax.amount)}
        />
      ))}
      {t.withholding > 0 && (
        <SummaryRow label="Potongan (PPh)" value={'−' + rupiah(t.withholding)} color="red.7" />
      )}
    </>
  );
}

export function SalesIdentity({ doc, type, label, icon: Icon, children }) {
  return (
    <Group gap="md" wrap="nowrap" miw={0}>
      <ThemeIcon size={52} radius="md" color="primary.9" style={{ flexShrink: 0 }}>
        <Icon size={26} />
      </ThemeIcon>
      <Box miw={0}>
        <DocumentTypeLabel>{label}</DocumentTypeLabel>
        <Group gap="xs">
          <Title
            order={2}
            fz={{ base: 20, md: 24 }}
            c="slate.9"
            style={{ overflowWrap: 'anywhere' }}
          >
            {doc.number || 'Draf'}
          </Title>
          <CopyDetailLink
            hash={formatHash({ name: type, id: doc.id })}
            number={doc.number || label}
          />
          {children}
        </Group>
        <Text fz="sm" c="slate.6">
          {formatDate(doc.date)}
        </Text>
      </Box>
    </Group>
  );
}

export function SideCard({ icon, title, description, children, footer, flush }) {
  return (
    <Card withBorder radius="lg" padding={0} bg="white">
      <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <CardHead icon={icon} desc={description}>
          {title}
        </CardHead>
      </Box>
      {flush ? (
        children
      ) : (
        <Box p="lg" style={{ overflowWrap: 'anywhere' }}>
          {children}
        </Box>
      )}
      {footer}
    </Card>
  );
}

export function SalesInfo({ title, description, cells }) {
  return (
    <SideCard title={title} description={description} icon={Info} flush>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={1} verticalSpacing={1} bg="gray.2">
        {cells.filter(Boolean).map(([label, value], i, rows) => (
          <Box
            key={label}
            px="lg"
            py="md"
            miw={0}
            bg="white"
            style={{ gridColumn: i === rows.length - 1 && i % 2 === 0 ? '1 / -1' : undefined }}
          >
            <Text fz={11} fw={600} c="slate.6">
              {label}
            </Text>
            <Text
              component="div"
              fz="sm"
              fw={700}
              c="slate.9"
              lh={1.35}
              style={{ overflowWrap: 'anywhere' }}
            >
              {value || '—'}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
    </SideCard>
  );
}

export function SalesSummary({ title, description, children, label, value, tone = 'primary' }) {
  return (
    <SideCard
      icon={Calculator}
      title={title}
      description={description}
      footer={
        <Group
          justify="space-between"
          px="lg"
          py="md"
          bg={tone + '.0'}
          c={tone + '.9'}
          gap="xs"
          style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
        >
          <Text fz="sm" fw={600}>
            {label}
          </Text>
          <Text fz="lg" fw={700} style={{ overflowWrap: 'anywhere' }}>
            {value}
          </Text>
        </Group>
      }
    >
      {children}
    </SideCard>
  );
}
