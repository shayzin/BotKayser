require('dotenv').config();
const { 
  Client, 
  GatewayIntentBits, 
  Partials, 
  EmbedBuilder, 
  ActionRowBuilder, 
  StringSelectMenuBuilder, 
  PermissionsBitField,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

client.once('ready', () => {
  console.log(`✅ Connecté en tant que ${client.user.tag}`);
});

client.login(process.env.TOKEN);

// === ENVOI DU MESSAGE DE CREATION DE TICKET ===
client.on('messageCreate', async (message) => {
  if (message.content === '!ticket' && message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
    const embed = new EmbedBuilder()
      .setTitle('🎫 Créer un Ticket')
      .setDescription('Choisis le type de ticket que tu veux créer :')
      .setColor('#2f3136');

    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket_select')
      .setPlaceholder('Choisis une catégorie...')
      .addOptions([
        { label: '🛡️ Demande de modération', value: 'moderation' },
        { label: '💡 Aide', value: 'aide' },
        { label: '❓ Questions', value: 'question' }
      ]);

    const row = new ActionRowBuilder().addComponents(menu);
    await message.channel.send({ embeds: [embed], components: [row] });
  }
});

// === CREATION DU TICKET ===
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  if (interaction.customId !== 'ticket_select') return;

  const category = interaction.values[0];
  const guild = interaction.guild;
  const member = interaction.member;

  const staffRoles = [
    '1436332232884359229',
    '1436332195739336884',
    '1132379892382699520'
  ];

  const existing = guild.channels.cache.find(c => c.name === `ticket-${member.user.username.toLowerCase()}`);
  if (existing) return interaction.reply({ content: '🚫 Tu as déjà un ticket ouvert !', ephemeral: true });

  const permissionOverwrites = [
    { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: member.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }
  ];

  staffRoles.forEach(roleId => {
    permissionOverwrites.push({ id: roleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] });
  });

  const channel = await guild.channels.create({
    name: `ticket-${member.user.username}`,
    type: 0,
    permissionOverwrites
  });

  const embed = new EmbedBuilder()
    .setColor('#2b2d31')
    .setTitle('🎫 Nouveau Ticket')
    .setDescription(`> Catégorie : **${category}**\n> Utilisateur : ${member}`)
    .setFooter({ text: 'Le staff te répondra bientôt.' });

  await channel.send({ embeds: [embed] });

  // === AJOUT DU BOUTON POUR FERMER ===
  const closeButton = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('close_ticket')
      .setLabel('🔒 Fermer le Ticket')
      .setStyle(ButtonStyle.Danger)
  );
  await channel.send({ components: [closeButton] });

  // === FORMULAIRE OU MESSAGE ===
  if (category === 'moderation') {
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setTitle('🛡️ Formulaire de Demande de Modération')
          .setColor('#5865f2')
          .setDescription(
            `Merci de remplir ton formulaire ici :\n\n` +
            `👉 **https://docs.google.com/forms/d/e/1FAIpQLSeVzr9xS5C2RUC2mKtUtrxRFkuynkByIkBhJ3S_pQpK3wm9_w/viewform?pli=1&pli=1**\n\n` +
            `Une fois terminé, un membre du staff prendra en charge ta demande.`
          )
      ]
    });
  } else {
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor('#2b2d31')
          .setDescription('🕒 Merci de patienter, un membre du staff va arriver sous peu.')
      ]
    });
  }

  await interaction.reply({ content: `✅ Ticket créé : ${channel}`, ephemeral: true });
});


// === FERMETURE DU TICKET (STAFF SEULEMENT + LOGS TXT) ===
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;
  if (interaction.customId !== 'close_ticket') return;

  const staffRoles = [
    '1436332232884359229', //Modo Discord
    '1436332195739336884', //Modo Twitch
    '1132379892382699520'  //Bot
  ];

  // Vérifie si l'utilisateur est staff
  if (!interaction.member.roles.cache.some(role => staffRoles.includes(role.id))) {
    return interaction.reply({ content: '🚫 Tu n’as pas la permission de fermer ce ticket.', ephemeral: true });
  }

  await interaction.reply({ content: '🔒 Fermeture du ticket... génération du log.', ephemeral: true });

  try {
    // === RÉCUPÉRATION DES MESSAGES ===
    const messages = await interaction.channel.messages.fetch({ limit: 100 });
    const sorted = messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);

    let transcript = `===== LOG DU TICKET : ${interaction.channel.name} =====\n`;
    transcript += `Fermé par : ${interaction.member.user.tag}\nDate : ${new Date().toLocaleString()}\n\n`;

    sorted.forEach(msg => {
      const time = new Date(msg.createdTimestamp).toLocaleString();
      transcript += `[${time}] ${msg.author.tag}: ${msg.content || "[Embed / Pièce jointe]"}\n`;
    });

    // === CRÉATION DU FICHIER TXT ===
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(__dirname, `${interaction.channel.name}.txt`);
    fs.writeFileSync(filePath, transcript);

    // === ENVOI DANS LE SALON LOGS ===
    const logsChannel = interaction.guild.channels.cache.find(c => c.name === 'logs-ticket');
    if (logsChannel) {
      const logEmbed = new EmbedBuilder()
        .setColor('#ff4747')
        .setTitle('🔒 Ticket Fermé')
        .setDescription(
          `**Ticket :** ${interaction.channel.name}\n` +
          `**Fermé par :** ${interaction.member}\n` +
          `**Date :** <t:${Math.floor(Date.now() / 1000)}:F>`
        );

      await logsChannel.send({ embeds: [logEmbed] });
      await logsChannel.send({ files: [filePath] });
    }

    // Supprime le fichier temporaire après envoi
    fs.unlinkSync(filePath);
  } catch (err) {
    console.error('Erreur lors de la génération du log :', err);
  }

  // === SUPPRESSION DU TICKET ===
  setTimeout(() => {
    interaction.channel.delete().catch(console.error);
  }, 3000);
});


// === SERVER EXPRESS POUR RENDER ===
const express = require("express");
const app = express();

app.get("/healthz", (req, res) => res.send("OK"));
app.listen(3000, () => console.log("✅ Health check actif (Render OK)"));