// Composants d'interface : boutons, dialogues natifs, en-têtes, messages.
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

type Variant = "primary" | "secondary" | "ghost" | "amber" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-forest text-white hover:bg-forest-dark disabled:bg-forest/50",
  secondary: "bg-white text-forest ring-1 ring-inset ring-forest/30 hover:bg-sage-light disabled:text-forest/50",
  ghost: "text-forest hover:bg-sage-light",
  amber: "bg-amber text-ink hover:brightness-95",
  danger: "bg-white text-danger ring-1 ring-inset ring-danger/40 hover:bg-red-50",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "md" | "lg";
  icon?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", icon, block, className = "", children, type = "button", ...rest },
  ref,
) {
  const sizes = size === "lg" ? "min-h-14 px-6 text-base" : "min-h-12 px-4 text-[15px]";
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors disabled:cursor-not-allowed ${sizes} ${VARIANTS[variant]} ${block ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export function IconButton({ label, children, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-grid size-12 place-items-center rounded-2xl bg-white text-forest shadow-[var(--shadow-soft)] hover:bg-sage-light ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Flèche « retour » orientée selon le sens de lecture. */
export function BackIcon(props: { className?: string }) {
  return (
    <>
      <ArrowLeft aria-hidden className={`rtl:hidden ${props.className ?? ""}`} />
      <ArrowRight aria-hidden className={`hidden rtl:block ${props.className ?? ""}`} />
    </>
  );
}

export function PageHeader({ title, back = true, children }: { title: string; back?: boolean; children?: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
        {back && (
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
            className="-ms-2 inline-grid size-11 place-items-center rounded-xl text-forest hover:bg-sage-light"
            aria-label={t("nav.back")}
          >
            <BackIcon className="size-5" />
          </button>
        )}
        <h1 className="flex-1 text-xl font-bold">{title}</h1>
        {children}
      </div>
    </header>
  );
}

export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-3xl px-4 pb-28 pt-4 ${className}`}>{children}</div>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-soft)] ${className}`}>{children}</div>;
}

export function Notice({ tone = "info", children, role }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode; role?: string }) {
  const tones = {
    info: "bg-sage-light text-ink",
    warn: "bg-amber-light text-ink",
    error: "bg-red-50 text-danger",
    success: "bg-sage-light text-forest-dark",
  };
  return (
    <div role={role ?? (tone === "error" ? "alert" : undefined)} className={`rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}

/** Boîte de dialogue native : piège le focus, se ferme avec Échap, restaure le focus. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="adp-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="max-h-[92dvh] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="mb-4 flex items-start gap-3">
            <h2 id={titleId} className="flex-1 text-xl font-bold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="-me-2 -mt-1 inline-grid size-11 place-items-center rounded-xl text-muted hover:bg-sage-light"
              aria-label={t("nav.close")}
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, help, children, htmlFor }: { label: string; help?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[15px] font-semibold">
        {label}
      </label>
      {children}
      {help && <p className="text-sm leading-relaxed text-muted">{help}</p>}
    </div>
  );
}

export const inputClass =
  "block w-full min-h-12 rounded-xl border border-line bg-white px-3.5 text-base text-ink placeholder:text-muted/70 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20";

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted">
      <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-forest/30 border-t-forest" />
      {label}
    </span>
  );
}
