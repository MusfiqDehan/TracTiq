"""Add multi-tenant auth, two-tier feature flags, invites, contact inbox, and realtime comms tables.

Revision ID: 0002_platform_admin_auth_comms
Revises: 0001_initial_schema
Create Date: 2026-12-18 20:55:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_platform_admin_auth_comms"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Extend users table for password auth, super-admin tier, and active status
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.add_column(
        "users",
        sa.Column("is_super_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "users",
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column(
        "users",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.execute("CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email))")

    # 2. Platform & Company Feature Flags (two-tier control plane)
    op.create_table(
        "platform_feature_flags",
        sa.Column("feature_key", sa.String(length=64), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("updated_by", sa.String(length=64), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("feature_key"),
    )

    op.create_table(
        "company_feature_flags",
        sa.Column("company_id", sa.String(length=64), nullable=False),
        sa.Column("feature_key", sa.String(length=64), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_by", sa.String(length=64), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["feature_key"], ["platform_feature_flags.feature_key"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("company_id", "feature_key"),
    )

    # 3. Company Invites for multi-tenant onboarding
    op.create_table(
        "company_invites",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("company_id", sa.String(length=64), nullable=False),
        sa.Column("team_id", sa.String(length=64), nullable=True),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.Column("max_uses", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("use_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "role IN ('admin', 'team_member', 'observer')",
            name="ck_company_invites_role_valid",
        ),
        sa.CheckConstraint("max_uses >= 1", name="ck_company_invites_max_uses_pos"),
        sa.CheckConstraint("use_count >= 0", name="ck_company_invites_use_count_nonneg"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["team_id"], ["teams.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code", name="uq_company_invites_code"),
    )
    op.create_index("ix_company_invites_company_id", "company_invites", ["company_id"], unique=False)
    op.create_index("ix_company_invites_code", "company_invites", ["code"], unique=True)

    # 4. Persistent Team & Meeting Chat
    op.create_table(
        "chat_messages",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("company_id", sa.String(length=64), nullable=False),
        sa.Column("team_id", sa.String(length=64), nullable=False),
        sa.Column("meeting_id", sa.String(length=64), nullable=True),
        sa.Column("channel_type", sa.String(length=16), nullable=False),
        sa.Column("sender_id", sa.String(length=64), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "channel_type IN ('team', 'meeting')",
            name="ck_chat_messages_channel_type_valid",
        ),
        sa.CheckConstraint(
            "length(btrim(body)) >= 1 AND length(body) <= 4000",
            name="ck_chat_messages_body_len",
        ),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["team_id"], ["teams.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["meeting_id"], ["meetings.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_chat_messages_company_id", "chat_messages", ["company_id"], unique=False)
    op.create_index("ix_chat_messages_team_id", "chat_messages", ["team_id"], unique=False)
    op.create_index(
        "ix_chat_messages_team_channel_created",
        "chat_messages",
        ["team_id", "channel_type", "meeting_id", "created_at"],
        unique=False,
    )

    # 5. Realtime Call Sessions & Participants (provider-agnostic telemetry)
    op.create_table(
        "call_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("company_id", sa.String(length=64), nullable=False),
        sa.Column("team_id", sa.String(length=64), nullable=False),
        sa.Column("meeting_id", sa.String(length=64), nullable=True),
        sa.Column("room_name", sa.String(length=255), nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False, server_default="livekit"),
        sa.Column("call_type", sa.String(length=24), nullable=False),
        sa.Column("started_by", sa.String(length=64), nullable=True),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("peak_participants", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("screen_share_used", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint(
            "call_type IN ('team_huddle', 'meeting_call')",
            name="ck_call_sessions_type_valid",
        ),
        sa.CheckConstraint("peak_participants >= 0", name="ck_call_sessions_peak_nonneg"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["team_id"], ["teams.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["meeting_id"], ["meetings.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["started_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_call_sessions_company_id", "call_sessions", ["company_id"], unique=False)
    op.create_index("ix_call_sessions_team_id", "call_sessions", ["team_id"], unique=False)
    op.create_index("ix_call_sessions_room_name", "call_sessions", ["room_name"], unique=False)

    op.create_table(
        "call_participants",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("call_session_id", sa.String(length=64), nullable=False),
        sa.Column("company_id", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.String(length=64), nullable=False),
        sa.Column("role_at_join", sa.String(length=32), nullable=False),
        sa.Column(
            "promoted_to_speaker",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "joined_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("left_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["call_session_id"], ["call_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_call_participants_call_session_id",
        "call_participants",
        ["call_session_id"],
        unique=False,
    )
    op.create_index(
        "ix_call_participants_company_id", "call_participants", ["company_id"], unique=False
    )
    op.create_index("ix_call_participants_user_id", "call_participants", ["user_id"], unique=False)

    # 6. Public Contact Submissions (routed to Super-Admin inbox)
    op.create_table(
        "contact_submissions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("company_name", sa.String(length=255), nullable=True),
        sa.Column("team_size", sa.String(length=64), nullable=True),
        sa.Column("topic", sa.String(length=64), nullable=False, server_default="general"),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="new"),
        sa.Column("admin_notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("btrim(name) <> ''", name="ck_contact_name_nonempty"),
        sa.CheckConstraint("btrim(email) <> ''", name="ck_contact_email_nonempty"),
        sa.CheckConstraint("btrim(message) <> ''", name="ck_contact_message_nonempty"),
        sa.CheckConstraint(
            "topic IN ('demo', 'enterprise', 'support', 'partnership', 'general')",
            name="ck_contact_topic_valid",
        ),
        sa.CheckConstraint(
            "status IN ('new', 'in_review', 'resolved', 'archived')",
            name="ck_contact_status_valid",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_contact_submissions_email", "contact_submissions", ["email"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_contact_submissions_email", table_name="contact_submissions")
    op.drop_table("contact_submissions")

    op.drop_index("ix_call_participants_user_id", table_name="call_participants")
    op.drop_index("ix_call_participants_company_id", table_name="call_participants")
    op.drop_index("ix_call_participants_call_session_id", table_name="call_participants")
    op.drop_table("call_participants")

    op.drop_index("ix_call_sessions_room_name", table_name="call_sessions")
    op.drop_index("ix_call_sessions_team_id", table_name="call_sessions")
    op.drop_index("ix_call_sessions_company_id", table_name="call_sessions")
    op.drop_table("call_sessions")

    op.drop_index("ix_chat_messages_team_channel_created", table_name="chat_messages")
    op.drop_index("ix_chat_messages_team_id", table_name="chat_messages")
    op.drop_index("ix_chat_messages_company_id", table_name="chat_messages")
    op.drop_table("chat_messages")

    op.drop_index("ix_company_invites_code", table_name="company_invites")
    op.drop_index("ix_company_invites_company_id", table_name="company_invites")
    op.drop_table("company_invites")

    op.drop_table("company_feature_flags")
    op.drop_table("platform_feature_flags")

    op.execute("DROP INDEX IF EXISTS uq_users_email_lower")
    op.drop_column("users", "created_at")
    op.drop_column("users", "is_active")
    op.drop_column("users", "is_super_admin")
    op.drop_column("users", "password_hash")
