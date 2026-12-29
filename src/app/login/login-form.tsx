"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login, type LoginState } from "./actions";
import styles from "./login.module.scss";

const INITIAL_STATE: LoginState = { email: "" };

export function LoginForm() {
  const [state, action, pending] = useActionState(login, INITIAL_STATE);

  return (
    <form action={action} className={styles.form} noValidate>
      {/* Always present, so screen readers announce a message when it appears. */}
      <div role="alert">{state.message ? <p className={styles.alert}>{state.message}</p> : null}</div>
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        defaultValue={state.email}
        errors={state.fields?.email}
      />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        errors={state.fields?.password}
      />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

type FieldProps = {
  name: string;
  label: string;
  type: string;
  autoComplete: string;
  defaultValue?: string;
  errors?: string[];
};

function Field({ name, label, errors, ...input }: FieldProps) {
  const error = errors?.[0];
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      <Input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        {...input}
      />
      {error ? (
        <p id={`${name}-error`} className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
