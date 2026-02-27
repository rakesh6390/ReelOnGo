import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createApi, useAuth } from "../state/auth";

export default function LoginPage() {
  const nav = useNavigate();
  const { setAuth, token } = useAuth();
  const api = useMemo(() => createApi(token), [token]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.post("/api/auth/login", { email, password });
      setAuth({ user: res.data.user, token: res.data.token ?? null });
      nav("/app", { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white/5 border border-white/10 p-6 text-white">
        <div className="mb-6">
          <div className="text-2xl font-semibold">Connect</div>
          <div className="text-sm text-white/70">Sign in to continue</div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="text-sm text-white/70">Email</label>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
              placeholder="you@example.com"
              type="email"
              required
            />
          </div>
          <div>
            <label className="text-sm text-white/70">Password</label>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
              placeholder="••••••••"
              type="password"
              required
            />
          </div>

          {error ? <div className="text-sm text-red-300">{error}</div> : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 py-2 font-medium"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-4 text-sm text-white/70">
          No account?{" "}
          <Link className="text-sky-300 hover:text-sky-200" to="/register">
            Create one
          </Link>
        </div>
      </div>
    </div>
  );
}

