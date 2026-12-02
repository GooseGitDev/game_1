export async function buildGameAuthPayload(verifiedUser) {
    if (!verifiedUser) return null;

    let token = null;
    try {
        if (window.supabaseClient) {
            const { data: { session } } = await window.supabaseClient.auth.getSession();
            token = session?.access_token || null;
        }
    } catch (err) {
        console.warn("Could not extract session token for game handshake:", err);
    }

    return {
        userId: verifiedUser.id,
        email: verifiedUser.email,
        token
    };
}
