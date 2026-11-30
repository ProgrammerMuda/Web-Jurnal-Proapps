import { useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  FileInput,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from "@mantine/core";
import { rupiah, PR_STATUS } from "@/pages/Pembelian/utils.js";
import { roleLabel } from "@/pages/Pembelian/permissions.js";

const today = () => new Date().toLocaleDateString("sv-SE");
const can = (role, required) => role === required || role === "superadmin";
const initial = () => ({
  date: today(),
  allocations: {},
  id: crypto.randomUUID(),
  note: "",
  reference: "",
  bank: null,
  file: null,
});

export default function Payments({
  company,
  role,
  actor,
  board,
  call,
  storage,
  reload,
  selectedVoucher,
}) {
  const [action, setAction] = useState(null);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const upload = useRef(null);
  const change = (patch) => setForm((f) => ({ ...f, ...patch }));
  function open(type, row) {
    setError("");
    setForm(initial());
    upload.current = null;
    setAction({ type, row });
  }
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const row = action.row;
      if (action.type === "request") {
        await call("jurnal_submit_pr", {
          p_company: company,
          p_id: form.id,
          p_date: form.date,
          p_allocation: form.allocations,
          p_note: form.note,
        });
      } else if (action.type === "approve" || action.type === "reject") {
        await call("jurnal_decide_pr", {
          p_company: company,
          p_request: row.id,
          p_step: row.next_step,
          p_approve: action.type === "approve",
          p_reason: form.note || null,
        });
      } else if (action.type === "issue") {
        await call("jurnal_issue_vouchers", {
          p_company: company,
          p_request: row.id,
          p_date: form.date,
        });
      } else {
        if (!form.file || !form.bank || !form.reference.trim())
          throw new Error(
            "Lengkapi akun kas/bank, referensi, dan bukti transfer.",
          );
        if (upload.current?.file !== form.file) {
          const name = form.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const path =
            company + "/" + row.id + "/" + crypto.randomUUID() + "-" + name;
          const { error: failure } = await storage
            .from("jurnal-voucher-proofs")
            .upload(path, form.file);
          if (failure) throw failure;
          upload.current = { file: form.file, path };
        }
        await call("jurnal_pay_voucher", {
          p_company: company,
          p_voucher: row.id,
          p_date: form.date,
          p_bank: form.bank,
          p_reference: form.reference.trim(),
          p_proofs: [upload.current.path],
        });
      }
      setAction(null);
      reload();
    } catch (ex) {
      setError(ex.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const requests = board.requests;
  const vouchers = selectedVoucher
    ? board.vouchers.filter((v) => v.id === selectedVoucher)
    : board.vouchers;
  const titles = {
    request: "Ajukan Payment Request",
    approve: "Setujui Payment Request",
    reject: "Tolak Payment Request",
    issue: "Terbitkan Payment Voucher",
    pay: "Catat pembayaran voucher",
  };
  return (
    <Stack>
      {!selectedVoucher && (
        <Card withBorder>
          <Stack>
            <Group justify="space-between">
              <Title order={3}>Payment Request</Title>
              {can(role, "accounting") && board.bills.length > 0 && (
                <Button onClick={() => open("request")}>
                  Ajukan Payment Request
                </Button>
              )}
            </Group>
            {!requests.length && <Text>Belum ada Payment Request.</Text>}
            {!board.bills.length && can(role, "accounting") && (
              <Text size="sm" c="dimmed">
                Belum ada faktur vendor dengan saldo yang bisa diajukan.
              </Text>
            )}
            {requests.map((r) => (
              <Card withBorder key={r.id}>
                <Stack gap="xs">
                  <Group justify="space-between">
                    <Text fw={700}>{r.number}</Text>
                    <Text>{rupiah(r.amount)}</Text>
                  </Group>
                  <Text size="sm">
                    {PR_STATUS[r.status]?.label ?? r.status}
                    {r.next_step && " · " + roleLabel(r.next_step)}
                  </Text>
                  {(r.allocations ?? []).map((a, i) => (
                    <Text key={i} size="sm">
                      {a.vendor} · {a.bill} · {rupiah(a.amount)}
                    </Text>
                  ))}
                  {r.note && <Text size="sm">{r.note}</Text>}
                  <Group>
                    {r.next_step &&
                      can(role, r.next_step) &&
                      (role === "superadmin" || r.created_by !== actor) && (
                        <>
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => open("reject", r)}
                          >
                            Tolak
                          </Button>
                          <Button size="xs" onClick={() => open("approve", r)}>
                            Setujui
                          </Button>
                        </>
                      )}
                    {r.status === "disetujui" && can(role, "finance") && (
                      <Button size="xs" onClick={() => open("issue", r)}>
                        Terbitkan voucher
                      </Button>
                    )}
                  </Group>
                </Stack>
              </Card>
            ))}
          </Stack>
        </Card>
      )}
      <Card withBorder>
        <Stack>
          <Title order={3}>Payment Voucher</Title>
          {!vouchers.length && (
            <Text>
              {selectedVoucher
                ? "Voucher tidak ditemukan."
                : "Belum ada Payment Voucher."}
            </Text>
          )}
          {vouchers.map((v) => (
            <Card withBorder key={v.id}>
              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fw={700}>{v.number}</Text>
                  <Text>{rupiah(v.amount)}</Text>
                </Group>
                <Text>
                  {v.vendor} ·{" "}
                  {requests.find((r) => r.id === v.request_id)?.number}
                </Text>
                <Text size="sm">
                  {v.paid_on
                    ? "Dibayar " + v.paid_on + " · " + v.reference
                    : "Menunggu pembayaran"}
                </Text>
                {!v.paid_on && can(role, "finance") && (
                  <Group>
                    <Button size="xs" onClick={() => open("pay", v)}>
                      Catat pembayaran
                    </Button>
                  </Group>
                )}
              </Stack>
            </Card>
          ))}
        </Stack>
      </Card>
      <Modal
        opened={!!action}
        onClose={() => {
          if (!busy) setAction(null);
        }}
        title={titles[action?.type]}
        centered
      >
        {action && (
          <form onSubmit={submit}>
            <Stack>
              {action.row && (
                <Text fw={600}>
                  {action.row.number} · {rupiah(action.row.amount)}
                </Text>
              )}
              {action.type === "request" && (
                <>
                  <MultiSelect
                    required
                    label="Faktur vendor"
                    searchable
                    value={Object.keys(form.allocations)}
                    data={board.bills.map((b) => ({
                      value: b.id,
                      label: b.number + " · " + b.vendor,
                    }))}
                    onChange={(ids) =>
                      change({
                        allocations: Object.fromEntries(
                          ids.map((id) => [
                            id,
                            form.allocations[id] ??
                              board.bills.find((b) => b.id === id).available,
                          ]),
                        ),
                      })
                    }
                  />
                  {Object.entries(form.allocations).map(([id, val]) => {
                    const b = board.bills.find((bill) => bill.id === id);
                    return (
                      <NumberInput
                        key={id}
                        required
                        label={"Nominal " + b.number}
                        min={1}
                        max={Number(b.available)}
                        allowDecimal={false}
                        value={val}
                        onChange={(n) =>
                          change({
                            allocations: { ...form.allocations, [id]: n },
                          })
                        }
                      />
                    );
                  })}
                </>
              )}
              {["request", "pay", "issue"].includes(action.type) && (
                <TextInput
                  required
                  type="date"
                  label="Tanggal transaksi"
                  value={form.date}
                  max={today()}
                  min={action.row?.document_date}
                  onChange={(e) => change({ date: e.currentTarget.value })}
                />
              )}
              {["request", "reject"].includes(action.type) && (
                <Textarea
                  label={
                    action.type === "reject" ? "Alasan penolakan" : "Catatan"
                  }
                  required={action.type === "reject"}
                  value={form.note}
                  onChange={(e) => change({ note: e.currentTarget.value })}
                />
              )}
              {action.type === "pay" && (
                <>
                  <Select
                    required
                    label="Akun kas/bank"
                    value={form.bank}
                    data={board.banks}
                    onChange={(bank) => change({ bank })}
                  />
                  <TextInput
                    required
                    label="Referensi transfer"
                    value={form.reference}
                    onChange={(e) =>
                      change({ reference: e.currentTarget.value })
                    }
                  />
                  <FileInput
                    required
                    label="Bukti transfer"
                    value={form.file}
                    onChange={(file) => change({ file })}
                  />
                </>
              )}
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <Button type="submit" loading={busy}>
                {titles[action.type]}
              </Button>
            </Stack>
          </form>
        )}
      </Modal>
    </Stack>
  );
}
