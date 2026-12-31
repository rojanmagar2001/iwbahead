:::predict
You need to change one line of SSH configuration on 40 servers. You write a loop that runs `ssh host "sed -i ..."`. What could leave you unsure of the result?
---
Three hosts were down, two already had a different line so `sed` matched nothing, and one failed halfway. The loop does not know. You need a tool that states the desired result, checks each host, changes only what differs, and reports on every one.
:::

## Describe the end state

Configuration management tools such as Ansible, Puppet, Chef and Salt share one idea. You describe how a machine should look, and the tool works out what to do. Ansible is the easiest to start with: it connects over SSH, and the servers need only Python.

```yaml
# site.yml
- hosts: web
  become: true
  vars:
    admin_group: ops
  tasks:
    - name: Install Nginx
      ansible.builtin.apt:
        name: nginx
        state: present
        update_cache: true
        cache_valid_time: 3600

    - name: Allow SSH for the admin group only
      ansible.builtin.lineinfile:
        path: /etc/ssh/sshd_config
        regexp: '^#?AllowGroups'
        line: "AllowGroups {{ admin_group }}"
        validate: /usr/sbin/sshd -t -f %s
      notify: Reload SSH

  handlers:
    - name: Reload SSH
      ansible.builtin.service:
        name: ssh
        state: reloaded
```

- **Inventory** lists your hosts and groups, such as `web`.
- A **module** such as `apt` knows how to check and reach a state.
- A **handler** runs at the end, once, and only if something changed.
- `validate` tests the new file before it replaces the old one. It has saved many people from locking themselves out.

## Run it with care

```console
$ ansible-playbook -i hosts.ini site.yml --check --diff
$ ansible-playbook -i hosts.ini site.yml --limit web-01
$ ansible-playbook -i hosts.ini site.yml
PLAY RECAP *********************************************************
web-01  : ok=4  changed=0  unreachable=0  failed=0
web-02  : ok=4  changed=2  unreachable=0  failed=0
```

First a dry run, then one host, then the rest. Run it again and every host should say `changed=0`. If a task reports a change every time, it is not idempotent. The usual cause is `command` or `shell` where a proper module exists.

:::myth
Once a server is managed, it stays correct.
---
People still log in and change things during outages. That gap is called **drift**. Run the playbook on a schedule, at least with `--check`, and treat unexpected changes as a finding. If the emergency fix was right, put it in the code.
:::

## Pets and cattle

Another way to avoid drift is never to change a running server. You build a new image with the change, start fresh servers from it and delete the old ones. This is *immutable infrastructure*. Containers work this way.

:::debate repair servers or replace them?
**Replace:** every server is known and tested, and rollback means starting the previous image. It needs a fast build pipeline, and data must live elsewhere.

**Repair:** quicker for small changes, and the only realistic way for databases and physical machines.

Many teams bake the base image, then use configuration management for the last few settings. Which of your machines could you delete right now without worry? The others are your answer.
:::

:::try Manage two machines
1. Start two virtual machines or containers with SSH.
2. Write `hosts.ini` with a `[web]` group, and test it with `ansible web -i hosts.ini -m ansible.builtin.ping`
3. Write a playbook that creates a user, installs your key and installs Nginx.
4. Run it twice. The second run should change nothing.
5. Break a setting by hand on one machine, then run with `--check --diff` and find it.
:::

:::quiz
? A second run of the same playbook reports changed=3. What does that suggest?
- Three tasks failed the first time and worked on this run
+ Some tasks are not idempotent, or something else keeps changing the server
- Nothing, because changed counts every task that ran without an error
> A converged host should report no changes. Tasks that find nothing to do count as ok.
? When does a handler run?
- Before all tasks, to prepare the server
- Right after each task that notifies it
+ At the end, once, if a task notified it
> Ten config changes lead to one reload.
? What does --check do?
+ Reports what would change without changing it
- Checks the YAML and stops before it contacts any host
- Makes the changes, then checks that each one worked
> Pair it with --diff to see the lines. Tasks using raw commands are skipped in check mode.
? One word: what do you call the growing gap between what your code says and how a server really looks, after people change things by hand?
= drift
= configuration drift
= config drift
> Run the playbook on a schedule, at least with --check, to find it. If the manual fix was right, put it in the code.
? You changed a playbook that manages 40 servers. How do you roll it out safely, and how do you know it worked?
~ Do a dry run with `--check --diff` and read the changes. Run it for real on one host with `--limit`, check that host, then run it on the rest. Run it once more at the end: every host should report changed=0 and no failures.
> Each step limits the damage of a mistake. The last run proves that the servers match the code.
:::
