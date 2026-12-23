import { limparCodigo } from '@/admin/celulares';
import { CLASSE_DO_CAMPO } from '@/admin/Quadro';

export default function CampoDeCodigo({ valor, aoMudar, rotulo = 'Código de 6 números', autoFoco = true }: {
  valor: string;
  aoMudar: (codigo: string) => void;
  rotulo?: string;
  autoFoco?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {rotulo}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        autoFocus={autoFoco}
        placeholder="000000"
        value={valor}
        onChange={(e) => aoMudar(limparCodigo(e.target.value))}
        className={`${CLASSE_DO_CAMPO} text-center text-2xl font-semibold tracking-[0.35em] tabular-nums`}
      />
    </label>
  );
}
