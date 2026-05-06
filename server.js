require("dotenv").config();

const express = require("express");
const axios = require("axios");
const bodyParser = require("body-parser");
const OpenAI = require("openai");

const app = express();

app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GRAPH_API_VERSION = process.env.GRAPH_API_VERSION || "v20.0";
const openai = OPENAI_API_KEY ? new OpenAI({ apiKey: OPENAI_API_KEY }) : null;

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

  console.log("Verification webhook recue");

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
    console.warn("Objet webhook non reconnu");
    return res.sendStatus(404);
  }

  res.sendStatus(200);

  try {
    const entries = body.entry || [];

    for (const entry of entries) {
      const changes = entry.changes || [];

      for (const change of changes) {
        const value = change.value || {};
        const messages = value.messages || [];

        for (const message of messages) {
          if (!message.from) {
            console.warn("Message ignore : expediteur manquant");
            continue;
          }

          if (message.type !== "text") {
            console.log("Message non texte recu", {
              from: message.from,
              type: message.type
            });

            await sendWhatsAppMessage(
              message.from,
              "Je peux actuellement repondre aux messages texte uniquement."
            );

            continue;
          }

          const incomingText = message.text?.body || "";
          console.log("Message texte recu", {
            from: message.from,
            text: incomingText
          });

          const aiReply = await generateAIReply(incomingText);

          console.log("Reponse IA generee", {
            to: message.from,
            reply: aiReply
          });

          await sendWhatsAppMessage(message.from, aiReply);

          console.log("Reponse WhatsApp envoyee", {
            to: message.from
          });
        }
      }
    }
  } catch (error) {
    console.error("Erreur traitement webhook", {
      message: error.message,
      response: error.response?.data
    });
  }
});

async function generateAIReply(userMessage) {
  if (!openai) {
    console.error("OPENAI_API_KEY manquante. Reponse IA impossible.");
    return "Une erreur de configuration empeche l'assistant IA de repondre pour le moment.";
  }

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Tu es un assistant WhatsApp professionnel, clair, utile et concis. Reponds dans la meme langue que l'utilisateur lorsque c'est possible."
        },
        {
          role: "user",
          content: userMessage
        }
      ],
      temperature: 0.7,
      max_tokens: 500
    });

    const reply = completion.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      console.warn("Reponse OpenAI vide");
      return "Je n'ai pas pu generer une reponse pour le moment.";
    }

    return reply;
  } catch (error) {
    console.error("Erreur OpenAI", {
      message: error.message,
      response: error.response?.data
    });

    return "Desole, je rencontre un probleme technique pour repondre maintenant.";
  }
}

async function sendWhatsAppMessage(to, text) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    console.error("Configuration WhatsApp manquante", {
      hasWhatsAppToken: Boolean(WHATSAPP_TOKEN),
      hasPhoneNumberId: Boolean(PHONE_NUMBER_ID)
    });

    return;
  }

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${PHONE_NUMBER_ID}/messages`;

  try {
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
  } catch (error) {
    console.error("Erreur envoi WhatsApp", {
      to,
      message: error.message,
      response: error.response?.data
    });

    throw error;
  }
}

app.listen(PORT, () => {
  console.log(`Serveur demarre sur le port ${PORT}`);

  console.log("Verification variables environnement", {
    hasVerifyToken: Boolean(VERIFY_TOKEN),
    hasWhatsAppToken: Boolean(WHATSAPP_TOKEN),
    hasPhoneNumberId: Boolean(PHONE_NUMBER_ID),
    hasOpenAIKey: Boolean(OPENAI_API_KEY),
    graphApiVersion: GRAPH_API_VERSION
  });
});
