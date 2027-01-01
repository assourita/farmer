"""Lu automatiquement par gunicorn, quelle que soit la commande de démarrage.

Plusieurs fils par processus : une page lente n'empêche plus les autres, ni le
contrôle de santé de Render, de répondre.
"""

threads = 4
