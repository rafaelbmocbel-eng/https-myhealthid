import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { fecharButtonClass, FecharIcone } from "@/components/ui/fechar-button";

import { cn } from "@/lib/utils";
import { iniciarArrasto } from "@/lib/folhaArrastar";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  /** Janelas que já são tela cheia no celular (exportadores) não viram folha de baixo. */
  semFolha?: boolean;
};

// Padding próprio (p-0, p-3, px-2...) quebra a conta do rodapé fixo, que estica sobre o padding padrão.
const TEM_PADDING_PROPRIO = /(^|\s)p[xytblr]?-/;

const DialogContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  ({ className, children, semFolha, ...props }, ref) => (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        data-folha={semFolha ? undefined : ""}
        data-padding-proprio={className && TEM_PADDING_PROPRIO.test(className) ? "" : undefined}
        className={cn(
          "fixed left-[50%] top-[50%] z-50 grid w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-4 sm:p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] rounded-lg max-h-[90dvh] overflow-y-auto [&_[data-fechar-reserva]]:pr-12",
          className,
        )}
        {...props}
      >
        {children}
        <div data-folha-alca="" aria-hidden onPointerDown={iniciarArrasto} />
        <DialogPrimitive.Close aria-label="Fechar" className={cn(fecharButtonClass, "absolute right-3 top-3 z-30")}>
          <FecharIcone />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  ),
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, onPointerDown, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  // data-fechar-reserva: o conteúdo reserva espaço à direita para o botão de fechar.
  <div
    data-fechar-reserva=""
    className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)}
    onPointerDown={(e) => {
      onPointerDown?.(e);
      iniciarArrasto(e);
    }}
    {...props}
  />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  // data-rodape-folha: no app do profissional o rodapé fica preso na base da janela (ver index.css).
  <div data-rodape-folha="" data-rodape-padrao="" className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold leading-none tracking-tight", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
