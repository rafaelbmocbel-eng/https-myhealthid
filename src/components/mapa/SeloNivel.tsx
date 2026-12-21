import { ESTILO_NIVEL } from '@/components/mapa/estiloNivel';
import { ROTULO_NIVEL, type NivelEixo } from '@/utils/myid/mapaCliente';

export default function SeloNivel({ nivel }: { nivel: NivelEixo }) {
  const estilo = ESTILO_NIVEL[nivel];
  const Icone = estilo.icone;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${estilo.selo}`}>
      <Icone className="h-3.5 w-3.5" aria-hidden="true" />
      {ROTULO_NIVEL[nivel]}
    </span>
  );
}
