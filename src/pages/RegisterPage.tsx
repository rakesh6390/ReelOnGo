import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createApi, useAuth } from "../state/auth";

export default function RegisterPage() {
  const nav = useNavigate();
  const { setAuth, token } = useAuth();
  const api = useMemo(() => createApi(token), [token]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.post("/api/auth/register", { name, email, password });
      setAuth({ user: res.data.user, token: res.data.token ?? null });
      nav("/app", { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white/5 border border-white/10 p-6 text-white">
        <div className="mb-6">
          <div className="text-2xl font-semibold">Create account</div>
          <div className="text-sm text-white/70">Start chatting in seconds</div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="text-sm text-white/70">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl bg-black/30 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-sky-500"
              placeholder="Your name"
              type="text"
              required
            />
          </div>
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
              placeholder="At least 6 characters"
              type="password"
              minLength={6}
              required
            />
          </div>

          {error ? <div className="text-sm text-red-300">{error}</div> : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 py-2 font-medium"
          >
            {loading ? "Creating..." : "Create account"}
          </button>
        </form>

        <div className="mt-4 text-sm text-white/70">
          Already have an account?{" "}
          <Link className="text-sky-300 hover:text-sky-200" to="/login">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

