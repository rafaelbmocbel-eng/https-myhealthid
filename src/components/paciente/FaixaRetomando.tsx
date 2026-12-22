interface Props {
  onRecomecar: () => void;
}

export default function FaixaRetomando({ onRecomecar }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-primary/10 py-1 pl-3 pr-2 text-[13px] font-semibold text-primary">
      <span>Continuando de onde você parou.</span>
      <button
        type="button"
        onClick={onRecomecar}
        className="min-h-[44px] font-bold underline underline-offset-4"
      >
        Começar de novo
      </button>
    </div>
  );
}
