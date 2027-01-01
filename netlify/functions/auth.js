const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const reply = (data, status = 200) => new Response(
  JSON.stringify(data),
  {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  }
);

export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return reply({ error: "Method tidak diizinkan." }, 405);
  }

  try {
    const {
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY
    } = process.env;

    if (
      !SUPABASE_URL ||
      !SUPABASE_ANON_KEY ||
      !SUPABASE_SERVICE_ROLE_KEY
    ) {
      return reply({
        error: "Konfigurasi server belum lengkap."
      }, 500);
    }

    const body = await request.json();

    const action = String(body.action || "");
    const username = String(body.username || "").trim().toLowerCase();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    const adminHeaders = {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json"
    };

// UPDATE PASSWORD DARI LINK PEMULIHAN
if (action === "update-password") {
  const accessToken = String(body.access_token || "");

  if (!accessToken || password.length < 8) {
    return reply({
      success: false,
      error: "Password minimal 8 karakter atau tautan tidak valid."
    }, 400);
  }

  const update = await fetch(
    `${SUPABASE_URL}/auth/v1/user`,
    {
      method: "PUT",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ password })
    }
  );

  const result = await update.json();

  if (!update.ok || !result.id) {
    return reply({
      success: false,
      error: "Link pemulihan kedaluwarsa atau tidak valid. Minta link baru."
    }, 400);
  }

  return reply({
    success: true,
    message: "Password berhasil diperbarui."
  });
}
    
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      return reply({
        error: "Username harus 3–24 karakter (huruf, angka, garis bawah)."
      }, 400);
    }

    // REGISTER
    if (action === "register") {
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        password.length < 6
      ) {
        return reply({
          error: "Email tidak valid atau password minimal 6 karakter."
        }, 400);
      }

      const signup = await fetch(
        `${SUPABASE_URL}/auth/v1/signup`,
        {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            email,
            password,
            data: { username }
          })
        }
      );

      const data = await signup.json();

      if (!signup.ok || !data.user?.id) {
        console.error("[APISZ AUTH] Signup failed:", signup.status, {
          error: data.error,
          message: data.msg || data.message,
          code: data.code
        });

        return reply({
          error: "Pendaftaran gagal. Periksa email atau coba lagi."
        }, 400);
      }

      const profile = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles`,
        {
          method: "POST",
          headers: {
            ...adminHeaders,
            Prefer: "return=minimal"
          },
          body: JSON.stringify({
            id: data.user.id,
            username,
            email
          })
        }
      );

      if (!profile.ok) {
        console.error(
          "[APISZ AUTH] Profile creation failed:",
          profile.status,
          await profile.text()
        );

        return reply({
          error: "Profil gagal disimpan. Hubungi admin."
        }, 500);
      }

      return reply({
        success: true,
        message: data.session
          ? "Pendaftaran berhasil. Silakan masuk."
          : "Pendaftaran berhasil. Periksa email untuk konfirmasi."
      });
    }

    // LOGIN
    if (action === "login") {
      if (!password) {
        return reply({
          error: "Masukkan password."
        }, 400);
      }

      const lookup = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?select=email&username=eq.${encodeURIComponent(username)}&limit=1`,
        {
          headers: adminHeaders
        }
      );

      const rows = await lookup.json();

      if (!lookup.ok) {
  return reply({
    error: "Supabase Profile Error (" + lookup.status + "): " +
      (rows.message || rows.msg || rows.error || "Tidak ada detail error.")
  }, 500);
      }

      if (!rows.length || !rows[0].email) {
        return reply({
          error: "Username atau password salah."
        }, 401);
      }

      const login = await fetch(
        `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            email: rows[0].email,
            password
          })
        }
      );

      const session = await login.json();

      if (!login.ok || !session.access_token) {
        console.error(
          "[APISZ AUTH] Supabase login rejected:",
          login.status,
          {
            error: session.error,
            error_code: session.error_code,
            error_description: session.error_description,
            msg: session.msg
          }
        );

        return reply({
          error: "Username atau password salah."
        }, 401);
      }

      return reply({
        success: true,
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        user: {
          id: session.user.id,
          email: session.user.email,
          username
        }
      });
    }

    // FORGOT PASSWORD
    if (action === "forgot") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply({
          error: "Masukkan email yang valid."
        }, 400);
      }

      const lookup = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?select=id&username=eq.${encodeURIComponent(username)}&email=eq.${encodeURIComponent(email)}&limit=1`,
        {
          headers: adminHeaders
        }
      );

      const rows = await lookup.json();

      if (lookup.ok && rows.length) {
        const recovery = await fetch(
          `${SUPABASE_URL}/auth/v1/recover`,
          {
            method: "POST",
            headers: {
              apikey: SUPABASE_ANON_KEY,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ email })
          }
        );

        if (!recovery.ok) {
          console.error(
            "[APISZ AUTH] Recovery failed:",
            recovery.status
          );
        }
      }

      return reply({
        success: true,
        message: "Jika username dan email cocok, instruksi pemulihan akan dikirim ke email terdaftar."
      });
    }

    return reply({
      error: "Aksi tidak dikenal."
    }, 400);

  } catch (error) {
    console.error("[APISZ AUTH]", error.message);

    return reply({
      error: "Terjadi kesalahan pada server autentikasi."
    }, 500);
  }
};
