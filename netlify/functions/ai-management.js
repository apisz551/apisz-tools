
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const json = (data, status = 200) => new Response(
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
    return json({ error: "Method tidak diizinkan." }, 405);
  }

  try {
    const token = request.headers
      .get("Authorization")
      ?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return json({ error: "Silakan login terlebih dahulu." }, 401);
    }

    const {
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      APISZ_AI_BRIDGE_URL,
      APISZ_AI_API_KEY,
      BRIDGE_SECRET
    } = process.env;

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ error: "Konfigurasi autentikasi server belum lengkap." }, 500);
    }

    const auth = await fetch(
      `${SUPABASE_URL}/auth/v1/user`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${token}`
        }
      }
    );

    if (!auth.ok) {
      return json({ error: "Sesi login tidak valid." }, 401);
    }

    const user = await auth.json();

    const profileResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?select=username&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
        }
      }
    );

    if (!profileResponse.ok) {
      return json({ error: "Profil pengguna tidak dapat diverifikasi." }, 500);
    }

    const profiles = await profileResponse.json();
    const username = String(profiles[0]?.username || "").toLowerCase();
    const isOwner = username === "apisz";

    const body = await request.json().catch(() => ({}));

    if (body.action !== "status") {
      return json({ error: "Aksi tidak dikenal." }, 400);
    }

    return json({
      success: true,
      isOwner,
      username,
      aiConfigured: Boolean(
        APISZ_AI_BRIDGE_URL &&
        APISZ_AI_API_KEY &&
        BRIDGE_SECRET
      ),
      message: isOwner
        ? "Akses Owner terverifikasi."
        : "Akses pengguna."
    });

  } catch (error) {
    console.error("[APISZ AI MANAGEMENT]", error.message);

    return json({
      error: "Terjadi kesalahan pada server AI Management."
    }, 500);
  }
};
