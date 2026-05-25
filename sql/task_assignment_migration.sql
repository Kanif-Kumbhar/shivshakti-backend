create table if not exists public.task_assignments (
  id uuid primary key default gen_random_uuid(),
  title varchar(200) not null,
  description text not null,
  created_by uuid not null references public.users(id) on delete cascade,
  sender_role public.registration_type_enum not null,
  assignment_mode text not null check (assignment_mode in ('single', 'multiple', 'broadcast')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  due_date timestamptz null,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);

create table if not exists public.task_assignment_recipients (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.task_assignments(id) on delete cascade,
  recipient_user_id uuid not null references public.users(id) on delete cascade,
  recipient_role public.registration_type_enum not null,
  recipient_status text not null default 'pending' check (
    recipient_status in ('pending', 'accepted', 'in_progress', 'completed', 'rejected', 'cancelled')
  ),
  read_at timestamptz null,
  accepted_at timestamptz null,
  completed_at timestamptz null,
  remarks text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, recipient_user_id)
);

create index if not exists idx_task_assignments_created_by
  on public.task_assignments(created_by)
  where deleted_at is null;

create index if not exists idx_task_assignments_status
  on public.task_assignments(status, created_at desc)
  where deleted_at is null;

create index if not exists idx_task_assignment_recipients_user
  on public.task_assignment_recipients(recipient_user_id, recipient_status, created_at desc);

create index if not exists idx_task_assignment_recipients_task
  on public.task_assignment_recipients(task_id);

drop trigger if exists trg_task_assignments_updated_at on public.task_assignments;
create trigger trg_task_assignments_updated_at
before update on public.task_assignments
for each row execute function public.update_updated_at_column();

drop trigger if exists trg_task_assignment_recipients_updated_at on public.task_assignment_recipients;
create trigger trg_task_assignment_recipients_updated_at
before update on public.task_assignment_recipients
for each row execute function public.update_updated_at_column();
