import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PublicKey } from '@solana/web3.js';
import { token } from './campaign';
import { verifyDevnet, type Network } from './solana';
import { associatedTokenAddress, TOKEN_PROGRAM_ID } from './tokenAddress';

const roles = ['Creadora', 'Revisora', 'Aportante A', 'Aportante B'];
const solBudget = [50_000_000, 10_000_000, 10_000_000, 10_000_000];
const sol = (lamports: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 9 }).format(lamports / 1e9);

export function Pilot({ network, message }: { network: Network | null; message: string }) {
  const [addresses, setAddresses] = useState(() => roles.map(() => ''));
  const [both, setBoth] = useState(true);
  const [balances, setBalances] = useState<{ lamports: number; tokens: bigint }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const attempt = useRef(0);
  useEffect(() => () => { attempt.current++; }, []);
  const required = [0n, 0n, both ? 90n : 60n, both ? 60n : 40n];

  async function check(event: FormEvent) {
    event.preventDefault();
    if (!network || busy) return;
    let owners: PublicKey[];
    try {
      owners = addresses.map((value) => {
        const key = new PublicKey(value.trim());
        if (!PublicKey.isOnCurve(key.toBytes()) || key.equals(PublicKey.default)) throw new Error();
        return key;
      });
    } catch { setProblem('Ingresa cuatro direcciones públicas válidas para firmar en Solana.'); return; }
    if (new Set(owners.map((key) => key.toBase58())).size !== roles.length) {
      setProblem('Usa una dirección distinta para cada rol.'); return;
    }
    const id = ++attempt.current;
    setProblem(''); setBusy(true); setBalances(null);
    try {
      await verifyDevnet(network);
      const atas = owners.map((owner) => associatedTokenAddress(network.mint, owner));
      const accounts = await network.connection.getMultipleAccountsInfo([...owners, ...atas], 'finalized');
      if (id !== attempt.current) return;
      setBalances(owners.map((owner, index) => {
        const account = accounts[index + owners.length];
        if (account && (!account.owner.equals(TOKEN_PROGRAM_ID) || account.data.length < 165
          || !new PublicKey(account.data.subarray(0, 32)).equals(network.mint)
          || !new PublicKey(account.data.subarray(32, 64)).equals(owner))) throw new Error();
        return { lamports: accounts[index]?.lamports ?? 0, tokens: account?.data.readBigUInt64LE(64) ?? 0n };
      }));
    } catch { if (id === attempt.current) setProblem('Saldo sin verificar. Reintenta la consulta de Devnet.'); }
    finally { if (id === attempt.current) setBusy(false); }
  }

  return <main className="page workspace-page" id="contenido">
    <div className="workspace-heading"><div><h1>Preparar wallets</h1><p>Comprueba SOL para las firmas y tokens de prueba para los aportes.</p></div></div>
    <form className="workspace-card pilot-wallets" onSubmit={(event) => { void check(event); }}>
      <label><input type="checkbox" checked={both} onChange={(event) => setBoth(event.target.checked)} /> Preparar las campañas A y B</label>
      <p className="field-help">Presupuesto inicial sugerido de SOL · {sol(solBudget[0])} para la creadora y {sol(solBudget[1])} para cada otra wallet. Revisa el coste de cada firma en tu wallet.</p>
      <div className="fields-grid">{roles.map((role, index) => <div className="pilot-wallet" key={role}>
        <label className="field">{role}<input required disabled={busy} maxLength={44} spellCheck={false} autoComplete="off" value={addresses[index]}
          onChange={(event) => { setAddresses(addresses.map((value, position) => position === index ? event.target.value : value)); setBalances(null); setProblem(''); }} /></label>
        {required[index] > 0n && <p className="field-help">Necesita {token(required[index])} SPL de prueba.</p>}
        {balances && <div className="pilot-balances" role="status">
          <p>{sol(balances[index].lamports)} SOL · {token(balances[index].tokens)} SPL</p>
          {balances[index].lamports < solBudget[index] && <p>Faltan {sol(solBudget[index] - balances[index].lamports)} SOL para el presupuesto sugerido.</p>}
          {balances[index].tokens < required[index] && <p>Faltan {token(required[index] - balances[index].tokens)} SPL de prueba.</p>}
          {balances[index].lamports >= solBudget[index] && balances[index].tokens >= required[index] && <p>Lista según el presupuesto sugerido.</p>}
        </div>}
      </div>)}</div>
      {(problem || message) && <p className="notice notice-error" role="alert">{problem || message}</p>}
      <div className="workspace-actions"><button className="button button-primary" disabled={!network || busy} type="submit">{busy ? 'Consultando Devnet…' : problem.startsWith('Saldo') ? 'Reintentar saldos' : 'Verificar saldos'}</button>
        <a href="/ideas" className="button button-secondary">Preparar una idea</a><a href="/crear" className="inline-link">Abrir el editor</a></div>
    </form>
  </main>;
}
