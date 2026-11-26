"use client";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { createUnit } from "./actions";
import { UFS } from "@/lib/validation/br";

export function UnitForm() {
  return (
    <ActionForm action={createUnit} resetOnSuccess className="grid gap-3 sm:grid-cols-[2fr_1fr_1.5fr_0.8fr_auto] sm:items-end">
      <TextField label="Nome da unidade" name="name" placeholder="Ex.: Matriz Centro / Aeroporto" maxLength={120} required />
      <TextField label="Código" name="code" placeholder="Ex.: MAT-01" maxLength={24} />
      <TextField label="Cidade" name="city" placeholder="Ex.: Salvador" maxLength={80} />
      <SelectField
        label="UF"
        name="state"
        defaultValue=""
        placeholder="UF"
        options={UFS.map((uf) => ({ value: uf, label: uf }))}
      />
      <SubmitButton>Adicionar unidade</SubmitButton>
    </ActionForm>
  );
}
