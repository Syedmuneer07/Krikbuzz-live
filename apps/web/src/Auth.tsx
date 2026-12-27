import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  Check,
  Circle,
} from "lucide-react";
import { LoginSchema, SignupSchema } from "@krikbuzz/shared";
import { Dashboard } from "./Dashboard";
import { Header } from "./Header";
import { authApi, HttpError } from "./api";
import { useSession, signIn } from "./session";

function failure(error: unknown) {
  if (error instanceof HttpError) {
    switch (error.status) {
      case 400:
        return "Check your details and try again.";
      case 401:
        return "Invalid email or password.";
      case 403:
        return "You don’t have access to this page.";
      case 409:
        return "An account with this email already exists.";
      case 429:
        return "Too many attempts. Please wait before retrying.";
      case 503:
        return "Accounts are temporarily unavailable.";
    }
  }
  return "Unable to reach the service. Please try again.";
}
function AccountForm({ register }: { register: boolean }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [requirements, setRequirements] = useState([false, false]);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = new FormData(event.currentTarget);
    const login = { email: form.get("email"), password: form.get("password") };
    const result = register
      ? SignupSchema.safeParse({ ...login, name: form.get("name") })
      : LoginSchema.safeParse(login);
    const issues: Record<string, string> = {};
    if (!result.success)
      for (const issue of result.error.issues)
        issues[String(issue.path[0])] ??= issue.message;
    if (register && login.password !== form.get("confirm"))
      issues.confirm = "Passwords do not match.";
    setErrors(issues);
    if (!result.success || issues.confirm) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const data = register
        ? await authApi.signup(
            SignupSchema.parse(result.data),
            controller.signal,
          )
        : await authApi.login(result.data, controller.signal);
      if (controller.signal.aborted) return;
      signIn(data);
    } catch (err) {
      if (!controller.signal.aborted) setErrors({ form: failure(err) });
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  function field(
    id: string,
    label: string,
    autocomplete: string,
    secret = false,
  ) {
    const error = errors[id];
    return (
      <div>
        <label htmlFor={id} className="mb-2 block text-sm font-medium">
          {label}
        </label>
        <div className="relative">
          <input
            id={id}
            name={id}
            required
            autoComplete={autocomplete}
            type={
              secret && !visible[id]
                ? "password"
                : id === "email"
                  ? "email"
                  : "text"
            }
            aria-invalid={!!error}
            aria-describedby={
              error
                ? id + "-error"
                : register && id === "password"
                  ? "requirements"
                  : undefined
            }
            onChange={(e) => {
              const value = e.currentTarget.value;
              if (id === "password" && register)
                setRequirements([
                  Array.from(value).length >= 8,
                  value.length > 0 &&
                    !value.includes("\0") &&
                    new TextEncoder().encode(value).length <= 72,
                ]);
              setErrors((old) => ({ ...old, [id]: "", form: "" }));
            }}
            className={
              "w-full rounded-xl border bg-slate-950/60 px-4 py-3 pr-12 focus:border-emerald-300 " +
              (error ? "border-rose-300" : "border-slate-600")
            }
          />
          {secret && (
            <button
              type="button"
              aria-label={
                (visible[id] ? "Hide " : "Show ") + label.toLowerCase()
              }
              onClick={() => setVisible((old) => ({ ...old, [id]: !old[id] }))}
              className="absolute inset-y-0 right-0 px-4 text-slate-300"
            >
              {visible[id] ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          )}
        </div>
        {error && (
          <p
            role="alert"
            id={id + "-error"}
            className="mt-1 text-sm text-rose-300"
          >
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <form noValidate onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        {register && field("name", "Full name", "name")}
        {field("email", "Email", "email")}
        {field(
          "password",
          "Password",
          register ? "new-password" : "current-password",
          true,
        )}
        {register && (
          <>
            <ul
              id="requirements"
              className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300"
            >
              {["8+ characters", "Up to 72 UTF-8 bytes"].map((label, i) => (
                <li
                  key={label}
                  className={
                    "flex items-center gap-1 " +
                    (requirements[i] ? "text-emerald-300" : "")
                  }
                >
                  {requirements[i] ? (
                    <Check size={14} aria-label="Met" />
                  ) : (
                    <Circle size={10} aria-label="Required" />
                  )}
                  {label}
                </li>
              ))}
            </ul>
            {field("confirm", "Confirm password", "new-password", true)}
          </>
        )}
        {errors.form && (
          <p role="alert" className="text-sm text-rose-300">
            {errors.form}
          </p>
        )}
        <button className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-emerald-300 py-3 font-bold text-slate-950 hover:bg-emerald-200 disabled:opacity-70">
          {busy ? (
            <>
              <LoaderCircle className="motion-safe:animate-spin" size={18} />
              Please wait…
            </>
          ) : (
            <>
              {register ? "Create account" : "Log in"}
              <ArrowRight size={18} />
            </>
          )}
        </button>
      </fieldset>
    </form>
  );
}
export function LoginForm() {
  return <AccountForm register={false} />;
}
export function RegisterForm() {
  return <AccountForm register />;
}
function Page({ register }: { register: boolean }) {
  const session = useSession((s) => s.user);
  const location = useLocation();
  const methods = useQuery({
    queryKey: ["authMethods"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/auth/methods", { signal });
      return res.ok && (await res.json()).google === true;
    },
    retry: false,
  });
  const googleError = new URLSearchParams(location.search).get("google");
  if (session)
    return (
      <Navigate
        to={location.state?.from === "/profile" ? "/profile" : "/"}
        replace
      />
    );
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-10">
      <Header minimal />
      <main className="mx-auto max-w-md py-8 sm:py-14">
        <section className="overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl">
          <div className="relative overflow-hidden px-5 pt-7 sm:px-8">
            <div
              aria-hidden
              className="absolute -top-16 -right-10 size-40 rotate-45 rounded-full border border-emerald-300/30 bg-emerald-300/5"
            >
              <div className="mx-auto h-full w-3 border-x-2 border-dashed border-emerald-300/30" />
            </div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-emerald-300">
              Fan account
            </p>
            <h1 className="text-3xl font-bold tracking-tight">
              {register ? "Join Krikbuzz Live" : "Welcome back"}
            </h1>
          </div>
          <div className="p-5 sm:p-8">
            {register ? <RegisterForm /> : <LoginForm />}
            {methods.data && (
              <a
                className="mt-4 block rounded-xl border border-slate-500 p-3 text-center"
                href="/api/auth/google"
              >
                Continue with Google
              </a>
            )}
            {googleError && (
              <p role="alert" className="mt-3 text-amber-200">
                {googleError === "conflict"
                  ? "This email already has a password account. Sign in with your password."
                  : "Google sign-in could not be completed. Try again."}
              </p>
            )}
            <p className="mt-6 text-center text-sm text-slate-300">
              {register ? "Already a member? " : "New to Krikbuzz? "}
              <Link
                className="font-semibold text-emerald-300 underline-offset-4 hover:underline"
                to={register ? "/login" : "/register"}
                state={location.state}
              >
                {register ? "Log in" : "Register"}
              </Link>
            </p>
          </div>
        </section>
        <Link
          to="/"
          className="mx-auto mt-6 block w-fit text-sm text-slate-300 hover:text-white"
        >
          Continue as guest
        </Link>
      </main>
    </div>
  );
}
export function LoginPage() {
  return <Page register={false} />;
}
export function RegisterPage() {
  return <Page register />;
}
export function ProtectedRoute() {
  const user = useSession((s) => s.user);
  return user ? (
    <Outlet />
  ) : (
    <Navigate replace to="/login" state={{ from: "/profile" }} />
  );
}
function Profile() {
  const { data, error } = useQuery({
    queryKey: ["profile"],
    queryFn: ({ signal }) => authApi.me(signal),
    retry: false,
  });
  return (
    <div className="mx-auto max-w-3xl px-6">
      <Header />
      <main className="py-12">
        <h1 className="mb-6 text-3xl font-bold">Your profile</h1>
        {error ? (
          <p role="alert">{failure(error)}</p>
        ) : data ? (
          <div className="space-y-3 wrap-anywhere">
            <p>{data.user.name}</p>
            <p>{data.user.email}</p>
            <p className="text-emerald-300">{data.user.role}</p>
          </div>
        ) : (
          <p role="status">Loading profile…</p>
        )}
      </main>
    </div>
  );
}
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Dashboard />} />
    </Routes>
  );
}
