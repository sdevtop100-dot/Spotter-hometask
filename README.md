# Haulcast

A React and Django truck route planner. It compares weather at estimated checkpoint arrival times and ranks routes by exposure and travel time.

## Local development

Use Python 3.11 or newer and Node.js 22.12 or newer.

    python -m venv .venv
    # Activate the virtual environment before installing dependencies.
    python -m pip install -r requirements.txt
    npm install
    python manage.py runserver 127.0.0.1:8000

In another terminal, run `npm run dev` and open the local address printed by Vite.
