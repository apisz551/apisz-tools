
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });

  try {
    if (request.method !== "POST") {
      return json({ error: "Method tidak diizinkan." }, 405);
    }

    const token = request.headers
      .get("Authorization")
      ?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return json({ error: "Silakan login terlebih dahulu." }, 401);
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const authResponse = await fetch(
      `${supabaseUrl}/auth/v1/user`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${token}`
        }
      }
    );

    if (!authResponse.ok) {
      return json({ error: "Sesi login tidak valid." }, 401);
    }

    const user = await authResponse.json();

    const body = await request.json();

    if (!Array.isArray(body.messages)) {
      return json({ error: "Format pesan tidak valid." }, 400);
    }

    const aiResponse = await fetch(
      `${process.env.APISZ_AI_BRIDGE_URL}/api/chat`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.APISZ_AI_API_KEY}`,
          "X-Bridge-Secret": process.env.BRIDGE_SECRET
        },
        body: JSON.stringify({
          messages: body.messages
        }),
        signal: AbortSignal.timeout(120000)
      }
    );

    const result = await aiResponse.json();

    return json({
      success: aiResponse.ok,
      user_id: user.id,
      data: result
    }, aiResponse.status);

  } catch (error) {
    console.error("[APISZ TOOLS AI]", error.message);

    return json({
      error: "Terjadi kesalahan pada server AI."
    }, 500);
  }
};
