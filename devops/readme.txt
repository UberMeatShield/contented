Historical deployment notes.

These files still describe an older Buffalo-era host: nginx proxied to buffalo_app on port 3000, and Ansible installed Buffalo. The current app is a Gin server on port 8080. See devops/nginx.conf.j2 for the current proxy target.

Useful service restart on the old host:

sudo systemctl daemon-reload && sudo systemctl stop contented.service && sleep 1 && sudo systemctl start contented.service && journalctl -u contented.service -f

The Vagrant and Ansible playbooks have not been fully updated for Gin, Go 1.27, or the current Docker setup. Treat them as leftover notes until a later ops pass.
