import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ler = (caminho: string) => readFileSync(resolve(process.cwd(), caminho), 'utf8');

type Props = { semFolha?: boolean; className?: string; aoMudar?: (aberto: boolean) => void };

const Janela = ({ semFolha, className, aoMudar }: Props) => (
  <Dialog open onOpenChange={aoMudar}>
    <DialogContent semFolha={semFolha} className={className}>
      <DialogHeader>
        <DialogTitle>Novo paciente</DialogTitle>
        <DialogDescription>Preencha os dados</DialogDescription>
        <button type="button">Ação no título</button>
      </DialogHeader>
      <input aria-label="Nome" />
      <DialogFooter>
        <button type="button">Cancelar</button>
        <button type="button">Salvar</button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

const dialogo = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const alca = () => dialogo().querySelector<HTMLElement>('[data-folha-alca]')!;

// timeStamp começa em 1000: o React troca timeStamp 0 por Date.now().
function evento(tipo: string, props: { clientY: number; timeStamp?: number; pointerType?: string }) {
  const e = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientY: props.clientY });
  Object.defineProperty(e, 'pointerType', { value: props.pointerType ?? 'touch' });
  Object.defineProperty(e, 'isPrimary', { value: true });
  Object.defineProperty(e, 'pointerId', { value: 7 });
  if (props.timeStamp !== undefined) Object.defineProperty(e, 'timeStamp', { value: props.timeStamp });
  return e;
}

const disparar = (alvo: Element, e: Event) => act(() => { alvo.dispatchEvent(e); });

beforeEach(() => {
  vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: consulta.includes('max-width: 639px') }));
  Object.defineProperty(Element.prototype, 'setPointerCapture', { value: vi.fn(), configurable: true });
  Object.defineProperty(Element.prototype, 'releasePointerCapture', { value: vi.fn(), configurable: true });
  Object.defineProperty(Element.prototype, 'hasPointerCapture', { value: () => true, configurable: true });
  document.body.classList.add('app-profissional');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.className = '';
});

describe('DialogContent: marcas da folha', () => {
  it('toda janela de formulário leva a marca, a alça escondida para leitor de tela e o rodapé marcado', () => {
    render(<Janela />);
    expect(dialogo().hasAttribute('data-folha')).toBe(true);
    expect(alca().getAttribute('aria-hidden')).toBe('true');
    const rodape = dialogo().querySelector('[data-rodape-folha]')!;
    expect(rodape.hasAttribute('data-rodape-padrao')).toBe(true);
  });

  it('semFolha tira a janela do formato de folha (exportadores de tela cheia)', () => {
    render(<Janela semFolha />);
    expect(dialogo().hasAttribute('data-folha')).toBe(false);
  });

  it('padding próprio (p-0, px-2, pt-1) é marcado; variante responsiva e classes parecidas não', () => {
    for (const classe of ['p-0', 'px-2', 'pt-1', 'max-w-md p-3']) {
      render(<Janela className={classe} />);
      expect(dialogo().hasAttribute('data-padding-proprio'), classe).toBe(true);
      cleanup();
    }
    for (const classe of ['max-w-md', 'sm:p-0', 'pointer-events-none', 'gap-0 overflow-y-auto']) {
      render(<Janela className={classe} />);
      expect(dialogo().hasAttribute('data-padding-proprio'), classe).toBe(false);
      cleanup();
    }
  });

  it('o botão X continua dentro da janela e fecha', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    fireEvent.click(dialogo().querySelector('button[aria-label="Fechar"]')!);
    expect(aoMudar).toHaveBeenCalledWith(false);
  });
});

describe('arrastar a alça ou o título para fechar', () => {
  it('arrastar longe pela alça fecha, passando pelo mesmo botão X', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 260, timeStamp: 1400 }));
    expect(dialogo().style.transform).toBe('translateY(160px)');
    disparar(alca(), evento('pointerup', { clientY: 260, timeStamp: 1900 }));
    expect(aoMudar).toHaveBeenCalledWith(false);
  });

  it('arrasto curto e lento volta para o lugar e não fecha', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 130, timeStamp: 1500 }));
    disparar(alca(), evento('pointerup', { clientY: 130, timeStamp: 2000 }));
    expect(dialogo().style.transform).toBe('');
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it('puxão rápido fecha mesmo com pouca distância', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 170, timeStamp: 1080 }));
    disparar(alca(), evento('pointerup', { clientY: 170, timeStamp: 1100 }));
    expect(aoMudar).toHaveBeenCalledWith(false);
  });

  it('pelo título também fecha', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    const titulo = dialogo().querySelector('h2')!;
    disparar(titulo, evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(titulo.parentElement!, evento('pointermove', { clientY: 260, timeStamp: 1400 }));
    disparar(titulo.parentElement!, evento('pointerup', { clientY: 260, timeStamp: 1900 }));
    expect(aoMudar).toHaveBeenCalledWith(false);
  });

  it('para cima vira rolagem e não mexe a janela', () => {
    render(<Janela />);
    dialogo().scrollTop = 10;
    disparar(alca(), evento('pointerdown', { clientY: 200, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 150, timeStamp: 1100 }));
    expect(dialogo().scrollTop).toBe(60);
    expect(dialogo().style.transform).toBe('');
  });

  it('não começa o arrasto em botão do título, com mouse, sem a marca do profissional ou em tela larga', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    const botao = dialogo().querySelector('h2')!.parentElement!.querySelector('button')!;
    disparar(botao, evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(botao, evento('pointermove', { clientY: 300, timeStamp: 1100 }));
    expect(dialogo().style.transform).toBe('');

    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000, pointerType: 'mouse' }));
    disparar(alca(), evento('pointermove', { clientY: 300, timeStamp: 1100 }));
    expect(dialogo().style.transform).toBe('');

    document.body.classList.remove('app-profissional');
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 300, timeStamp: 1100 }));
    expect(dialogo().style.transform).toBe('');

    document.body.classList.add('app-profissional');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 300, timeStamp: 1100 }));
    expect(dialogo().style.transform).toBe('');
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it('se o X não fechar (por exemplo, "descartar alterações?") a janela volta para o lugar', () => {
    vi.useFakeTimers();
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 300, timeStamp: 1400 }));
    disparar(alca(), evento('pointerup', { clientY: 300, timeStamp: 1900 }));
    expect(aoMudar).toHaveBeenCalledWith(false);
    expect(dialogo().style.transform).toBe('translateY(200px)');
    act(() => { vi.advanceTimersByTime(150); });
    expect(dialogo().style.transform).toBe('');
  });

  it('toque cancelado pelo sistema volta para o lugar sem fechar', () => {
    const aoMudar = vi.fn();
    render(<Janela aoMudar={aoMudar} />);
    disparar(alca(), evento('pointerdown', { clientY: 100, timeStamp: 1000 }));
    disparar(alca(), evento('pointermove', { clientY: 300, timeStamp: 1100 }));
    disparar(alca(), evento('pointercancel', { clientY: 300, timeStamp: 1120 }));
    expect(dialogo().style.transform).toBe('');
    expect(aoMudar).not.toHaveBeenCalled();
  });
});

describe('onde a folha e o rodapé fixo são usados no código', () => {
  it('os dois exportadores de tela cheia saem do formato de folha', () => {
    expect(ler('src/components/angular/ExportarSocialDialog.tsx')).toMatch(/<DialogContent semFolha /);
    expect(ler('src/components/angular/video/ExportarVideoDialog.tsx')).toMatch(/<DialogContent semFolha /);
  });

  it('as linhas de botões dos formulários mais usados estão marcadas para ficar à vista', () => {
    expect(ler('src/pages/Agenda.tsx')).toMatch(/<div data-rodape-folha className="flex gap-2 pt-1">/);
    expect(ler('src/pages/Pacientes.tsx').match(/<div data-rodape-folha className="flex gap-3 pt-[12]">/g)).toHaveLength(2);
    expect(ler('src/pages/PacientePerfil.tsx')).toMatch(/<div data-rodape-folha className="flex gap-3 pt-2">/);
  });

  it('o portal do cliente não usa nada disso', () => {
    for (const arq of ['src/components/paciente/PacienteLayout.tsx', 'src/main-paciente.tsx']) {
      let texto = '';
      try { texto = ler(arq); } catch { /* arquivo pode não existir nesta versão */ }
      expect(texto).not.toMatch(/app-profissional|folhaArrastar|data-rodape-folha/);
    }
  });
});
