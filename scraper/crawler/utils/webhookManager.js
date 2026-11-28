// webhookManager.js
// Utility for sending and updating Discord webhook messages

const got = require("got");

/**
 * Send a new Discord webhook message
 * @param {string} webhookUrl - The Discord webhook URL
 * @param {Object} embedData - The embed data to send
 * @param {string} username - The username to display for the webhook
 * @returns {Promise<string|null>} The message ID if successful, null otherwise
 */
async function sendWebhook(webhookUrl, embedData, username = "DB Stats Logger") {
  try {
    const response = await got.post(`${webhookUrl}?wait=true`, {
      json: {
        content: null,
        embeds: [embedData],
        username: username,
        attachments: []
      },
      responseType: "json",
      timeout: { request: 10000 },
      retry: { limit: 2, methods: ["POST"] }
    });
    
    return response.body && response.body.id ? response.body.id : null;
  } catch (error) {
    console.error("Error sending webhook:", error.message);
    return null;
  }
}

/**
 * Update an existing Discord webhook message
 * @param {string} webhookUrl - The Discord webhook URL
 * @param {string} messageId - The message ID to update
 * @param {Object} embedData - The embed data to send
 * @param {string} username - The username to display for the webhook
 * @returns {Promise<boolean>} True if successful, false otherwise
 */
async function updateWebhook(webhookUrl, messageId, embedData, username = "DB Stats Logger") {
  try {
    const updateUrl = `${webhookUrl}/messages/${messageId}`;
    await got.patch(updateUrl, {
      json: {
        content: null,
        embeds: [embedData],
        username: username,
        attachments: []
      },
      responseType: "json",
      timeout: { request: 10000 },
      retry: { limit: 2, methods: ["PATCH"] }
    });
    
    return true;
  } catch (error) {
    console.error("Error updating webhook:", error.message);
    return false;
  }
}

module.exports = {
  sendWebhook,
  updateWebhook
};
