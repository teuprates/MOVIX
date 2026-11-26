"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Bot, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, SimulatedBadge } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

type Msg = {
  role: "user" | "assistant";
  content: string;
  mode?: "ia" | "roteiro";
  intent?: string;
  isCritical?: boolean;
  promptVersion?: string;
  feedback?: 1 | -1;
};

/** Chat do locatário (Vix IA v2.0). `localAnswer` permite reutilizar na demo pública com respostas locais. */
export function AssistantChat({ suggestions, aiEnabled, localAnswer }: { suggestions: string[]; aiEnabled: boolean; localAnswer?: (q: string) => string }) {
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content: "Olá! Sou a Vix, a assistente virtual do MOVIX. Posso ajudar com parcelas, contratos, vistorias, uso informativo do veículo e ocorrências. (Orientações informativas — não substituem avaliação mecânica profissional).",
      mode: "roteiro",
    },
  ]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const sendFeedback = async (idx: number, rating: 1 | -1) => {
    const msg = messages[idx];
    if (!msg || msg.role !== "assistant" || msg.feedback) return;
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, feedback: rating } : m)));
    if (localAnswer) {
      toast.success("Obrigado pelo feedback!");
      return;
    }
    try {
      await fetch("/api/assistente", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          mode: msg.mode ?? "roteiro",
          intent: msg.intent,
          isCritical: Boolean(msg.isCritical),
        }),
      });
      toast.success("Feedback registrado.");
    } catch {
      // ignora erro de rede em telemetria de feedback
    }
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || pending) return;
    const history = messages.slice(1).slice(-8).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: q }]);
    setInput("");
    setPending(true);
    try {
      if (localAnswer) {
        await new Promise((r) => setTimeout(r, 450));
        setMessages((m) => [...m, { role: "assistant", content: localAnswer(q), mode: "roteiro" }]);
      } else {
        const res = await fetch("/api/assistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q, history }) });
        const data = await res.json();
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            content: data.reply ?? data.error ?? "Não consegui responder agora.",
            mode: data.mode,
            intent: data.intent,
            isCritical: data.isCritical,
            promptVersion: data.promptVersion,
          },
        ]);
      }
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "Sem conexão. Tente novamente.", mode: "roteiro" }]);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex h-[min(70dvh,36rem)] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-brand"><Bot className="size-4" /></span>
        <div className="flex-1">
          <p className="text-sm font-semibold">Vix IA</p>
          <p className="text-[11px] text-muted">{aiEnabled ? "IA com guardrails e roteiro de reserva" : "Respostas roteirizadas — IA não configurada"}</p>
        </div>
        {!aiEnabled && <SimulatedBadge>roteiro simulado</SimulatedBadge>}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
                m.role === "user"
                  ? "rounded-br-sm bg-primary text-white"
                  : m.isCritical
                    ? "rounded-bl-sm border border-danger/40 bg-danger-soft text-fg"
                    : "rounded-bl-sm bg-surface-2",
              )}
            >
              {m.isCritical && (
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-danger">
                  <AlertTriangle className="size-3.5" aria-hidden /> Alerta de segurança — não é diagnóstico mecânico
                </p>
              )}
              {m.content}
              {m.role === "assistant" && m.mode && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {m.mode === "roteiro" ? (
                      <SimulatedBadge>resposta roteirizada — simulado</SimulatedBadge>
                    ) : (
                      <span className="block text-[10px] uppercase tracking-wide opacity-60">
                        resposta por IA {m.promptVersion ? `· ${m.promptVersion}` : ""}
                      </span>
                    )}
                  </div>
                  {i > 0 && (
                    <div className="inline-flex items-center gap-1 text-xs text-muted" aria-label="Avaliar resposta">
                      <button
                        type="button"
                        disabled={Boolean(m.feedback)}
                        onClick={() => sendFeedback(i, 1)}
                        className={cn("rounded p-1 hover:bg-surface", m.feedback === 1 && "text-success")}
                        aria-label="Resposta útil"
                        title="Resposta útil"
                      >
                        <ThumbsUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(m.feedback)}
                        onClick={() => sendFeedback(i, -1)}
                        className={cn("rounded p-1 hover:bg-surface", m.feedback === -1 && "text-danger")}
                        aria-label="Resposta não ajudou"
                        title="Resposta não ajudou"
                      >
                        <ThumbsDown className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        {pending && <div className="w-16 rounded-2xl bg-surface-2 px-3 py-2 text-sm text-muted" aria-label="Digitando">•••</div>}
        <div ref={endRef} />
      </div>
      <div className="flex gap-2 overflow-x-auto border-t border-border px-3 py-2">
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => send(s)} className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-muted hover:border-primary hover:text-fg">{s}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2 border-t border-border p-3">
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Digite sua pergunta" aria-label="Mensagem" maxLength={500} />
        <Button type="submit" size="icon" aria-label="Enviar" loading={pending}><Send className="size-4" /></Button>
      </form>
    </div>
  );
}
