
import {
    SlashCommandBuilder,
    PermissionFlagsBits,
    MessageFlags,
    ChannelType,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    EmbedBuilder
} from 'discord.js';

import { getColor } from '../../config/bot.js';
import { successEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import {
    TitanBotError,
    ErrorTypes,
    replyUserError
} from '../../utils/errorHandler.js';

import {
    initializeJoinToCreate,
    getChannelConfiguration,
    updateChannelConfig,
    removeTriggerChannel,
    hasManageGuildPermission,
    logConfigurationChange,
    getConfiguration
} from '../../services/joinToCreateService.js';

const DEFAULT_TEMPLATE = "{username}'s Room";
const DEFAULT_BITRATE = 64;
const MAX_USER_LIMIT = 99;
const MIN_BITRATE = 8;
const MAX_BITRATE = 384;

const TEMPLATES = [
    "{username}'s Room",
    "{username}'s Channel",
    "{username}'s Lounge",
    "{username}'s Space",
    "{displayName}'s Room",
    "{username}'s VC",
    "{username}'s Music Room",
    "{username}'s Gaming Room",
    "{username}'s Chat Room",
    "{username}'s Private Room"
];

function ephemeral() {
    return { flags: MessageFlags.Ephemeral };
}

async function sendError(interaction, message) {
    const payload = {
        content: `❌ ${message}`,
        ...ephemeral()
    };

    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.followUp(payload);
        } else {
            await interaction.reply(payload);
        }
    } catch (error) {
        logger.error('Could not send interaction error:', error);
    }
}

function getChannelConfig(config) {
    return config?.channelConfig || {};
}

function getTemplate(config) {
    return getChannelConfig(config).nameTemplate
        || config?.channelNameTemplate
        || DEFAULT_TEMPLATE;
}

function getUserLimit(config) {
    return getChannelConfig(config).userLimit
        ?? config?.userLimit
        ?? 0;
}

function getBitrate(config) {
    return getChannelConfig(config).bitrate
        ?? config?.bitrate
        ?? DEFAULT_BITRATE * 1000;
}

function validateNumber(value, min, max, label) {
    const number = Number(value);

    if (!Number.isInteger(number) || number < min || number > max) {
        throw new Error(`${label} must be between ${min} and ${max}.`);
    }

    return number;
}

function createDashboardEmbed(triggerChannel, config) {
    return new EmbedBuilder()
        .setColor(getColor('info'))
        .setTitle('Join to Create Dashboard')
        .setDescription(
            `Manage the settings for ${triggerChannel}.\n\n` +
            'Use the buttons below to update your configuration.'
        )
        .addFields(
            {
                name: 'Name Template',
                value: `\`${getTemplate(config)}\``,
                inline: false
            },
            {
                name: 'User Limit',
                value: getUserLimit(config) === 0
                    ? 'Unlimited'
                    : `${getUserLimit(config)} users`,
                inline: true
            },
            {
                name: 'Bitrate',
                value: `${getBitrate(config) / 1000} kbps`,
                inline: true
            }
        )
        .setFooter({
            text: 'Join to Create • Configuration Dashboard'
        })
        .setTimestamp();
}

function createDashboardButtons(channelId, disabled = false) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`jtc_name_${channelId}`)
            .setLabel('Name Template')
            .setEmoji('📝')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),

        new ButtonBuilder()
            .setCustomId(`jtc_limit_${channelId}`)
            .setLabel('User Limit')
            .setEmoji('👥')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),

        new ButtonBuilder()
            .setCustomId(`jtc_bitrate_${channelId}`)
            .setLabel('Bitrate')
            .setEmoji('🎵')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),

        new ButtonBuilder()
            .setCustomId(`jtc_delete_${channelId}`)
            .setLabel('Remove')
            .setEmoji('🗑️')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(disabled)
    );
}

export default {
    data: new SlashCommandBuilder()
        .setName('jointocreate')
        .setDescription('Manage the Join to Create voice channel system.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)

        .addSubcommand(sub =>
            sub
                .setName('setup')
                .setDescription('Create a Join to Create trigger channel.')

                .addChannelOption(option =>
                    option
                        .setName('category')
                        .setDescription('Category for temporary voice channels.')
                        .addChannelTypes(ChannelType.GuildCategory)
                )

                .addStringOption(option =>
                    option
                        .setName('channel_name')
                        .setDescription('Default temporary channel name.')
                        .addChoices(
                            ...TEMPLATES.map(template => ({
                                name: template,
                                value: template
                            }))
                        )
                )

                .addIntegerOption(option =>
                    option
                        .setName('user_limit')
                        .setDescription('Maximum users (0 = unlimited).')
                        .setMinValue(0)
                        .setMaxValue(99)
                )

                .addIntegerOption(option =>
                    option
                        .setName('bitrate')
                        .setDescription('Voice bitrate in kbps.')
                        .setMinValue(MIN_BITRATE)
                        .setMaxValue(MAX_BITRATE)
                )
        )

        .addSubcommand(sub =>
            sub
                .setName('dashboard')
                .setDescription('Manage an existing Join to Create system.')

                .addChannelOption(option =>
                    option
                        .setName('trigger_channel')
                        .setDescription('Select the trigger voice channel.')
                        .setRequired(true)
                        .addChannelTypes(ChannelType.GuildVoice)
                )
        ),

    category: 'utility',

    async execute(interaction, config, client) {
        try {
            if (!interaction.guild) {
                return interaction.reply({
                    content: 'This command can only be used in a server.',
                    ...ephemeral()
                });
            }

            if (!hasManageGuildPermission(interaction.member)) {
                return interaction.reply({
                    content: 'You need **Manage Server** permission.',
                    ...ephemeral()
                });
            }

            await interaction.deferReply(ephemeral());

            const subcommand = interaction.options.getSubcommand();

            if (subcommand === 'setup') {
                return await handleSetup(interaction, client);
            }

            if (subcommand === 'dashboard') {
                return await handleDashboard(interaction, client);
            }

        } catch (error) {
            logger.error('Join to Create command error:', error);

            const message = error instanceof TitanBotError
                ? error.userMessage
                : 'An unexpected error occurred. Please try again.';

            await sendError(interaction, message);
        }
    }
};

// ==========================================
// SETUP
// ==========================================

async function handleSetup(interaction, client) {
    const guild = interaction.guild;

    const category = interaction.options.getChannel('category');
    const nameTemplate =
        interaction.options.getString('channel_name') || DEFAULT_TEMPLATE;

    const userLimit =
        interaction.options.getInteger('user_limit') ?? 0;

    const bitrate =
        interaction.options.getInteger('bitrate') ?? DEFAULT_BITRATE;

    let triggerChannel;

    try {
        const existingConfig = await getConfiguration(client, guild.id);

        if (Array.isArray(existingConfig?.triggerChannels)) {
            for (const channelId of existingConfig.triggerChannels) {
                const channel = await guild.channels
                    .fetch(channelId)
                    .catch(() => null);

                if (channel) {
                    throw new Error(
                        `A Join to Create system already exists: ${channel}.\n` +
                        'Use `/jointocreate dashboard` to manage it.'
                    );
                }

                await removeTriggerChannel(client, guild.id, channelId);
            }
        }

        triggerChannel = await guild.channels.create({
            name: 'Join to Create',
            type: ChannelType.GuildVoice,
            parent: category?.id,
            userLimit: 0,
            bitrate: 64000,
            reason: `Join to Create setup by ${interaction.user.tag}`
        });

        await initializeJoinToCreate(
            client,
            guild.id,
            triggerChannel.id,
            {
                nameTemplate,
                userLimit,
                bitrate: bitrate * 1000,
                categoryId: category?.id
            }
        );

        await logConfigurationChange(
            client,
            guild.id,
            interaction.user.id,
            'Initialized Join to Create',
            {
                channelId: triggerChannel.id,
                nameTemplate,
                userLimit,
                bitrate
            }
        );

        const embed = successEmbed(
            'Join to Create Setup Complete',
            [
                `Trigger Channel: ${triggerChannel}`,
                '',
                `**Name Template:** \`${nameTemplate}\``,
                `**User Limit:** ${userLimit === 0 ? 'Unlimited' : userLimit}`,
                `**Bitrate:** ${bitrate} kbps`,
                `**Category:** ${category?.name || 'Root Level'}`
            ].join('\n')
        );

        return await interaction.editReply({
            embeds: [embed]
        });

    } catch (error) {
        // Roll back the trigger channel if configuration setup failed.
        if (triggerChannel) {
            await triggerChannel.delete('Join to Create setup rollback')
                .catch(deleteError => {
                    logger.error('Could not roll back trigger channel:', deleteError);
                });
        }

        throw error;
    }
}

// ==========================================
// DASHBOARD
// ==========================================

async function handleDashboard(interaction, client) {
    const triggerChannel =
        interaction.options.getChannel('trigger_channel');

    const guild = interaction.guild;

    const currentConfig = await getChannelConfiguration(
        client,
        guild.id,
        triggerChannel.id
    );

    if (!currentConfig) {
        return interaction.editReply({
            content: 'No Join to Create configuration was found for this channel.'
        });
    }

    const embed = createDashboardEmbed(triggerChannel, currentConfig);
    const row = createDashboardButtons(triggerChannel.id);

    await interaction.editReply({
        embeds: [embed],
        components: [row]
    });

    const message = await interaction.fetchReply();

    const collector = message.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 300000
    });

    collector.on('collect', async buttonInteraction => {
        try {
            if (buttonInteraction.user.id !== interaction.user.id) {
                return buttonInteraction.reply({
                    content: 'Only the command user can use this dashboard.',
                    ...ephemeral()
                });
            }

            if (!hasManageGuildPermission(buttonInteraction.member)) {
                return buttonInteraction.reply({
                    content: 'You need **Manage Server** permission.',
                    ...ephemeral()
                });
            }

            const channelId = triggerChannel.id;
            const customId = buttonInteraction.customId;

            if (customId === `jtc_name_${channelId}`) {
                await handleNameTemplate(buttonInteraction, triggerChannel, client);
            } else if (customId === `jtc_limit_${channelId}`) {
                await handleUserLimit(buttonInteraction, triggerChannel, client);
            } else if (customId === `jtc_bitrate_${channelId}`) {
                await handleBitrate(buttonInteraction, triggerChannel, client);
            } else if (customId === `jtc_delete_${channelId}`) {
                await handleDeletion(buttonInteraction, triggerChannel, client);
            }

        } catch (error) {
            logger.error('Dashboard interaction error:', error);
            await sendError(
                buttonInteraction,
                error.message || 'Something went wrong.'
            );
        }
    });

    collector.on('end', async () => {
        try {
            await message.edit({
                components: [createDashboardButtons(triggerChannel.id, true)]
            });
        } catch (error) {
            logger.debug('Could not disable dashboard buttons:', error);
        }
    });
}

// ==========================================
// NAME TEMPLATE
// ==========================================

async function handleNameTemplate(interaction, triggerChannel, client) {
    const config = await getChannelConfiguration(
        client,
        interaction.guild.id,
        triggerChannel.id
    );

    const modal = new ModalBuilder()
        .setCustomId(`jtc_name_modal_${triggerChannel.id}`)
        .setTitle('Update Name Template')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('template')
                    .setLabel('Channel name template')
                    .setPlaceholder("{username}'s Room")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setMaxLength(100)
                    .setValue(getTemplate(config))
            )
        );

    await interaction.showModal(modal);

    let submitted;

    try {
        submitted = await interaction.awaitModalSubmit({
            filter: i =>
                i.customId === `jtc_name_modal_${triggerChannel.id}` &&
                i.user.id === interaction.user.id,
            time: 60000
        });
    } catch {
        return;
    }

    const newTemplate = submitted.fields
        .getTextInputValue('template')
        .trim();

    if (!newTemplate) {
        return submitted.reply({
            content: 'Please enter a valid channel name template.',
            ...ephemeral()
        });
    }

    await updateChannelConfig(
        client,
        interaction.guild.id,
        triggerChannel.id,
        { nameTemplate: newTemplate }
    );

    await logConfigurationChange(
        client,
        interaction.guild.id,
        interaction.user.id,
        'Updated channel name template',
        {
            channelId: triggerChannel.id,
            newTemplate
        }
    );

    await submitted.reply({
        embeds: [
            successEmbed(
                'Template Updated',
                `New template: \`${newTemplate}\``
            )
        ],
        ...ephemeral()
    });
}

// ==========================================
// USER LIMIT
// ==========================================

async function handleUserLimit(interaction, triggerChannel, client) {
    const config = await getChannelConfiguration(
        client,
        interaction.guild.id,
        triggerChannel.id
    );

    const currentLimit = getUserLimit(config);

    const modal = new ModalBuilder()
        .setCustomId(`jtc_limit_modal_${triggerChannel.id}`)
        .setTitle('Update User Limit')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('limit')
                    .setLabel('User limit (0-99, 0 = unlimited)')
                    .setPlaceholder('0')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setMinLength(1)
                    .setMaxLength(2)
                    .setValue(String(currentLimit))
            )
        );

    await interaction.showModal(modal);

    let submitted;

    try {
        submitted = await interaction.awaitModalSubmit({
            filter: i =>
                i.customId === `jtc_limit_modal_${triggerChannel.id}` &&
                i.user.id === interaction.user.id,
            time: 60000
        });
    } catch {
        return;
    }

    try {
        const limit = validateNumber(
            submitted.fields.getTextInputValue('limit').trim(),
            0,
            MAX_USER_LIMIT,
            'User limit'
        );

        await updateChannelConfig(
            client,
            interaction.guild.id,
            triggerChannel.id,
            { userLimit: limit }
        );

        await logConfigurationChange(
            client,
            interaction.guild.id,
            interaction.user.id,
            'Updated user limit',
            {
                channelId: triggerChannel.id,
                userLimit: limit
            }
        );

        await submitted.reply({
            embeds: [
                successEmbed(
                    'User Limit Updated',
                    `New limit: ${limit === 0 ? 'Unlimited' : `${limit} users`}`
                )
            ],
            ...ephemeral()
        });

    } catch (error) {
        await submitted.reply({
            content: `❌ ${error.message}`,
            ...ephemeral()
        });
    }
}

// ==========================================
// BITRATE
// ==========================================

async function handleBitrate(interaction, triggerChannel, client) {
    const config = await getChannelConfiguration(
        client,
        interaction.guild.id,
        triggerChannel.id
    );

    const currentBitrate = getBitrate(config) / 1000;

    const modal = new ModalBuilder()
        .setCustomId(`jtc_bitrate_modal_${triggerChannel.id}`)
        .setTitle('Update Voice Bitrate')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('bitrate')
                    .setLabel('Bitrate in kbps (8-384)')
                    .setPlaceholder('64')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                    .setMinLength(1)
                    .setMaxLength(3)
                    .setValue(String(currentBitrate))
            )
        );

    await interaction.showModal(modal);

    let submitted;

    try {
        submitted = await interaction.awaitModalSubmit({
            filter: i =>
                i.customId === `jtc_bitrate_modal_${triggerChannel.id}` &&
                i.user.id === interaction.user.id,
            time: 60000
        });
    } catch {
        return;
    }

    try {
        const bitrate = validateNumber(
            submitted.fields.getTextInputValue('bitrate').trim(),
            MIN_BITRATE,
            MAX_BITRATE,
            'Bitrate'
        );

        await updateChannelConfig(
            client,
            interaction.guild.id,
            triggerChannel.id,
            { bitrate: bitrate * 1000 }
        );

        await logConfigurationChange(
            client,
            interaction.guild.id,
            interaction.user.id,
            'Updated voice bitrate',
            {
                channelId: triggerChannel.id,
                bitrate
            }
        );

        await submitted.reply({
            embeds: [
                successEmbed(
                    'Bitrate Updated',
                    `New bitrate: **${bitrate} kbps**`
                )
            ],
            ...ephemeral()
        });

    } catch (error) {
        await submitted.reply({
            content: `❌ ${error.message}`,
            ...ephemeral()
        });
    }
}

// ==========================================
// DELETE TRIGGER CHANNEL
// ==========================================

async function handleDeletion(interaction, triggerChannel, client) {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`jtc_confirm_${triggerChannel.id}`)
            .setLabel('Confirm Delete')
            .setStyle(ButtonStyle.Danger),

        new ButtonBuilder()
            .setCustomId(`jtc_cancel_${triggerChannel.id}`)
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
        embeds: [
            warningEmbed(
                'Remove Join to Create',
                `Are you sure you want to remove **${triggerChannel.name}**?\n\n` +
                'This will remove its Join to Create configuration.'
            )
        ],
        components: [row],
        ...ephemeral()
    });

    const message = await interaction.fetchReply();

    const collector = message.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 60000,
        max: 1,
        filter: i => i.user.id === interaction.user.id
    });

    collector.on('collect', async button => {
        try {
            if (!hasManageGuildPermission(button.member)) {
                return button.reply({
                    content: 'You need **Manage Server** permission.',
                    ...ephemeral()
                });
            }

            if (button.customId === `jtc_cancel_${triggerChannel.id}`) {
                return button.update({
                    embeds: [
                        successEmbed(
                            'Cancelled',
                            'Channel removal has been cancelled.'
                        )
                    ],
                    components: []
                });
            }

            await removeTriggerChannel(
                client,
                interaction.guild.id,
                triggerChannel.id
            );

            await logConfigurationChange(
                client,
                interaction.guild.id,
                interaction.user.id,
                'Removed Join to Create trigger',
                {
                    channelId: triggerChannel.id,
                    channelName: triggerChannel.name
                }
            );

            // Delete the trigger channel only if it is empty.
            if (triggerChannel.members.size === 0) {
                await triggerChannel.delete(
                    'Join to Create trigger removed by administrator'
                ).catch(error => {
                    logger.warn('Could not delete trigger channel:', error);
                });
            }

            await button.update({
                embeds: [
                    successEmbed(
                        'Join to Create Removed',
                        `**${triggerChannel.name}** has been removed from the system.`
                    )
                ],
                components: []
            });

        } catch (error) {
            logger.error('Join to Create deletion error:', error);

            if (button.deferred || button.replied) {
                await button.followUp({
                    content: '❌ Failed to remove the Join to Create channel.',
                    ...ephemeral()
                }).catch(() => {});
            } else {
                await button.reply({
                    content: '❌ Failed to remove the Join to Create channel.',
                    ...ephemeral()
                }).catch(() => {});
            }
        }
    });

    collector.on('end', async collected => {
        if (collected.size === 0) {
            await message.edit({
                components: []
            }).catch(() => {});
        }
    });
}
