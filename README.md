# QR Tags App

Web application built with React, Vite, Tailwind CSS, and Firebase to manage QR tags and handle item/owner contact workflows while keeping personal details private.

## Key Features

- **Owner Dashboard (`src/Dashboard.jsx`):** Manage QR tags and monitor tag status.
- **Found Item View (`src/FoundPage.jsx`):** Dedicated page when a scanned tag is opened.
- **Firebase Integration (`src/firebase.js`):** Handles authentication and Firestore data access.
- **Fast Vite + Tailwind Setup:** Clean styling and fast local development/builds.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend / Auth / DB:** Firebase Authentication, Cloud Firestore, Firebase Hosting

## Project Structure

```text
qr-tags-app/
├── src/
│   ├── Dashboard.jsx
│   ├── FoundPage.jsx
│   ├── firebase.js
│   ├── main.jsx
│   └── style.css
├── index.html
├── package.json
└── vite.config.js
