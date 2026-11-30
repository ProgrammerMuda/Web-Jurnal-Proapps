import { useEffect, useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Container,
  Group,
  MantineProvider,
  PasswordInput,
  Select,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { createClient } from "@supabase/supabase-js";
import Payments from "./Payments.jsx";
import { CaretLeft } from "@/components/Icon.jsx";
import mark from "@/assets/mark.svg";
import ledgerPhoto from "./buku-besar.jpg";
import styles from "./Login.module.css";
import { TeamLedgerProvider } from "@/lib/store.jsx";
import LaporanKeuangan from "@/pages/LaporanKeuangan/LaporanKeuangan.jsx";
import DaftarAkun from "@/pages/DaftarAkun/DaftarAkun.jsx";
import { theme } from "@/theme/theme.js";
import { rupiah } from "@/pages/Pembelian/utils.js";

const configured =
  import.meta.env.VITE_SUPABASE_URL &&
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = configured
  ? createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    )
  : null;

async function rpc(name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const credentials = { email: email.trim(), password };
      const result = register
        ? await client.auth.signUp({
            ...credentials,
            options: {
              emailRedirectTo: new URL("?ruang=tim", window.location.href).href,
            },
          })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) throw result.error;
      if (register && !result.data.session) {
        setPassword("");
        setVisible(false);
        setRegister(false);
        setMessage("Cek email untuk verifikasi akun, lalu masuk di sini.");
      }
    } catch (e) {
      const messages = {
        invalid_credentials:
          "Email atau kata sandi salah. Periksa kembali dan coba lagi.",
        email_not_confirmed: "Verifikasi email kamu sebelum masuk.",
        weak_password: "Gunakan kata sandi yang lebih kuat.",
        over_request_rate_limit:
          "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
      };
      setError(messages[e.code] ?? e.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src={mark} width="36" height="36" alt="" />
          Jurnal Proapps
        </div>
        <a
          className={styles.back}
          href={window.location.pathname + "#ringkasan"}
        >
          <CaretLeft aria-hidden="true" size={16} /> Kembali ke prototipe
        </a>
      </header>
      <section className={styles.panel} aria-labelledby="team-auth-title">
        <div className={styles.art}>
          <img src={ledgerPhoto} alt="" />
        </div>
        <div className={styles.content}>
          <form className={styles.form} onSubmit={submit}>
            <h1 id="team-auth-title">
              {register ? "Buat akun tim" : "Masuk ke ruang tim"}
            </h1>
            <p className={styles.intro}>
              {register
                ? "Gunakan alamat email yang diundang oleh admin."
                : "Gunakan akun tim untuk membuka pembukuan perusahaan."}
            </p>
            <label className={styles.field}>
              Alamat email
              <input
                type="email"
                autoComplete="username"
                name="email"
                required
                placeholder="nama@perusahaan.com"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
              />
            </label>
            <PasswordInput
              classNames={{
                root: styles.password,
                label: styles.label,
                input: styles.passwordWell,
                innerInput: styles.passwordText,
                visibilityToggle: styles.eye,
              }}
              label="Kata sandi"
              withAsterisk={false}
              visible={visible}
              onVisibilityChange={setVisible}
              visibilityToggleButtonProps={{
                "aria-label": visible
                  ? "Sembunyikan kata sandi"
                  : "Tampilkan kata sandi",
                "aria-pressed": visible,
              }}
              autoComplete={register ? "new-password" : "current-password"}
              name="password"
              placeholder={register ? "Buat kata sandi" : "Masukkan kata sandi"}
              required
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
            {error && (
              <Alert color="red" role="alert">
                {error}
              </Alert>
            )}
            {message && <Alert role="status">{message}</Alert>}
            <button
              className={styles.submit}
              type="submit"
              disabled={loading}
              aria-busy={loading}
            >
              {loading
                ? register
                  ? "Mendaftarkan akun…"
                  : "Memeriksa akun…"
                : register
                  ? "Buat akun"
                  : "Masuk"}
            </button>
            <div className={styles.switcher}>
              {register ? "Sudah punya akun?" : "Punya undangan dari admin?"}{" "}
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setRegister(!register);
                  setPassword("");
                  setVisible(false);
                  setError("");
                  setMessage("");
                }}
              >
                {register ? "Masuk" : "Daftar akun"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}

function useRead(load, deps) {
  const key = JSON.stringify(deps);
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    load().then(
      (data) => {
        if (active) setResult({ key, data });
      },
      (e) => {
        if (active) setResult({ key, error: e.message });
      },
    );
    return () => {
      active = false;
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return result?.key === key ? result : { loading: true };
}

function AccountLedger({ company, refresh }) {
  const [code, setCode] = useState(null);
  const accounts = useRead(
    () => rpc("jurnal_accounts", { p_company: company }),
    [company, refresh],
  );
  const lines = useRead(
    () =>
      code
        ? rpc("jurnal_account_transactions", {
            p_company: company,
            p_account: code,
            p_through: new Date().toLocaleDateString("sv-SE"),
          })
        : Promise.resolve([]),
    [company, code, refresh],
  );
  return (
    <Card withBorder padding="lg">
      <Stack>
        <Title order={3}>Jurnal transaksi per akun</Title>
        {accounts.error && (
          <Alert color="red" role="alert">
            {accounts.error}
          </Alert>
        )}
        <Select
          label="Daftar akun"
          placeholder={accounts.loading ? "Memuat akun…" : "Pilih akun"}
          searchable
          value={code}
          onChange={setCode}
          data={(accounts.data ?? []).map((a) => ({
            value: a.id,
            label: a.id + " · " + a.name,
          }))}
        />
        {lines.error && (
          <Alert color="red" role="alert">
            {lines.error}
          </Alert>
        )}
        {code && lines.loading && <Text role="status">Memuat jurnal…</Text>}
        {code && lines.data?.length === 0 && (
          <Text>Belum ada jurnal yang dibukukan pada akun ini.</Text>
        )}
        {code && lines.data?.length > 0 && (
          <Table.ScrollContainer minWidth={520}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  {["Tanggal", "Dokumen", "Debit", "Kredit"].map((t) => (
                    <Table.Th key={t}>{t}</Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines.data.map((l) => (
                  <Table.Tr key={l.line_id}>
                    <Table.Td>{l.posting_date}</Table.Td>
                    <Table.Td>{l.description}</Table.Td>
                    <Table.Td>{rupiah(l.debit)}</Table.Td>
                    <Table.Td>{rupiah(l.credit)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    </Card>
  );
}

function SharedBooks({ company, refresh, page }) {
  const result = useRead(async () => {
    const rows = await rpc("jurnal_report_entries", { p_company: company });
    return rows.map((e, i) => ({
      ...e,
      no: 17001 + i,
      journalHref: "#daftar-akun/jurnal/" + encodeURIComponent(e.id),
      href:
        e.sourceKind === "payment_voucher"
          ? "#pembelian/pv/" + encodeURIComponent(e.sourceId)
          : null,
    }));
  }, [company, refresh]);
  if (result.error)
    return (
      <Alert color="red" role="alert">
        {result.error}
      </Alert>
    );
  if (result.loading) return <Text role="status">Memuat laporan…</Text>;
  return (
    <TeamLedgerProvider entries={result.data}>
      {page === "laporan" ? <LaporanKeuangan /> : <DaftarAkun />}
    </TeamLedgerProvider>
  );
}

function SharedPayments({ company, refresh, role, actor, reload, hash }) {
  const board = useRead(
    () => rpc("jurnal_team_transactions", { p_company: company }),
    [company, refresh],
  );
  if (board.error)
    return (
      <Alert color="red" role="alert">
        {board.error}
      </Alert>
    );
  if (board.loading) return <Text role="status">Memuat pembayaran…</Text>;
  const matched = hash.match(/^#pembelian\/pv\/([^/?]+)/);
  return (
    <Payments
      company={company}
      board={board.data}
      role={role}
      actor={actor}
      selectedVoucher={matched && decodeURIComponent(matched[1])}
      call={rpc}
      storage={client.storage}
      reload={reload}
    />
  );
}

function Workspace({ session, hash }) {
  const [refresh, setRefresh] = useState(0);
  const [company, setCompany] = useState(null);
  const [exitError, setExitError] = useState("");
  const companies = useRead(async () => {
    await rpc("jurnal_accept_invitation");
    return rpc("jurnal_my_companies");
  }, [session.user.id, refresh]);
  const active =
    companies.data?.find((c) => c.company_id === company) ??
    companies.data?.[0];
  const page = hash.slice(1).split("/")[0];
  const finance =
    active &&
    ["superadmin", "accounting", "finance", "cfo", "bm"].includes(active.role);
  return (
    <Container
      size={page === "laporan" || page === "daftar-akun" ? "xl" : "md"}
      my="xl"
    >
      <Stack>
        <Group justify="space-between">
          <Title order={2}>{active?.name ?? "Jurnal Proapps"}</Title>
          <Button
            variant="default"
            onClick={async () => {
              const { error } = await client.auth.signOut();
              if (error) setExitError(error.message);
            }}
          >
            Keluar
          </Button>
        </Group>
        <Text size="sm">
          {session.user.email}
          {active && " · " + active.role}
        </Text>
        {companies.loading && (
          <Text role="status">Memeriksa akses perusahaan…</Text>
        )}
        {(companies.error || exitError) && (
          <Alert color="red" role="alert">
            {companies.error || exitError}
          </Alert>
        )}
        {companies.data?.length === 0 && (
          <Text>
            Email ini belum memiliki akses perusahaan. Hubungi admin Jurnal
            Proapps.
          </Text>
        )}
        {companies.data?.length > 1 && (
          <Select
            label="Perusahaan"
            value={active.company_id}
            onChange={setCompany}
            data={companies.data.map((c) => ({
              value: c.company_id,
              label: c.name,
            }))}
          />
        )}
        {finance && (
          <>
            <Group component="nav" aria-label="Modul tim">
              <Anchor href="?ruang=tim#pembelian/tab/payments">
                Pembayaran vendor
              </Anchor>
              <Anchor href="?ruang=tim#laporan">Laporan keuangan</Anchor>
              <Anchor href="?ruang=tim#daftar-akun">Daftar akun</Anchor>
            </Group>
            {page === "pembelian" ? (
              <SharedPayments
                company={active.company_id}
                role={active.role}
                actor={session.user.id}
                hash={hash}
                refresh={refresh}
                reload={() => setRefresh((v) => v + 1)}
              />
            ) : page === "laporan" ||
              (page === "daftar-akun" && hash.includes("/")) ? (
              <SharedBooks
                company={active.company_id}
                refresh={refresh}
                page={page}
              />
            ) : (
              <AccountLedger
                key={active.company_id}
                company={active.company_id}
                refresh={refresh}
              />
            )}
          </>
        )}
        {active && !finance && (
          <Text>
            Halaman keuangan hanya tersedia untuk peran keuangan dan approver.
          </Text>
        )}
        <Group>
          <Button variant="default" onClick={() => setRefresh((v) => v + 1)}>
            Muat ulang
          </Button>
          <Anchor href={window.location.pathname + "#ringkasan"}>
            Kembali ke prototipe
          </Anchor>
        </Group>
      </Stack>
    </Container>
  );
}

function Session({ hash }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) =>
      setState({ session }),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  if (!client)
    return (
      <Container my="xl">
        <Alert color="orange">
          Koneksi Supabase belum dikonfigurasi pada versi aplikasi ini.
        </Alert>
        <Anchor href={window.location.pathname + "#ringkasan"}>
          Kembali ke prototipe
        </Anchor>
      </Container>
    );
  if (state.loading)
    return (
      <Container my="xl">
        <Text>Memuat sesi…</Text>
      </Container>
    );
  return state.session ? (
    <Workspace
      key={state.session.user.id}
      session={state.session}
      hash={hash}
    />
  ) : (
    <Login />
  );
}

export default function Tim({ hash }) {
  return (
    <MantineProvider theme={theme}>
      <Session hash={hash} />
    </MantineProvider>
  );
}
