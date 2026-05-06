require("dotenv").config();

const express = require("express");
const axios = require("axios");
const bodyParser = require("body-parser");

const app = express();

app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const GRAPH_API_VERSION = process.env.GRAPH_API_VERSION || "v20.0";

app.get("/", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "whatsapp-cloud-api-backend"
  });
});

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verifie avec succes");
    return res.status(200).send(challenge);
  }

  console.warn("Echec de verification du webhook");
  return res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  const body = req.body;

  if (body.object !== "whatsapp_business_account") {
    return res.sendStatus(404);
  }

  try {
    const entries = body.entry || [];

    for (const entry of entries) {
      const changes = entry.changes || [];

      for (const change of changes) {
        const value = change.value || {};
        const messages = value.messages || [];

        for (const message of messages) {
          if (!message.from) {
            continue;
          }

          const incomingText = message.text?.body || "";
          console.log("Message recu", {
            from: message.from,
            type: message.type,
            text: incomingText
          });

          await sendWhatsAppMessage(
            message.from,
            "Merci pour votre message. Nous vous repondrons rapidement."
          );
        }
      }
    }

    return res.sendStatus(200);
  } catch (error) {
    console.error("Erreur traitement webhook", error.response?.data || error.message);
    return res.sendStatus(500);
  }
});

async function sendWhatsAppMessage(to, text) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    console.warn("WHATSAPP_TOKEN ou PHONE_NUMBER_ID manquant. Message non envoye.");
    return;
  }

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${PHONE_NUMBER_ID}/messages`;

  await axios.post(
    url,
    {
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: {
        body: text
      }
    },
    {
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json"
      }
    }
  );
}

app.listen(PORT, () => {
  console.log(`Serveur demarre sur le port ${PORT}`);
});
