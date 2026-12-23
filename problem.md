# Ticket Management System

## Problem
Responding to tickets in a human-friendly manner.

## Solution
A ticket management system that:

1. Reads all tickets
2. Classifies each ticket into a single category
3. Finds a related response from the knowledge base
4. Gives a human-friendly, customized response
5. Forwards the ticket to a human agent if it is too complex

## Ticket model

**Status**
- Open
- Resolved
- Closed

**Category** (a ticket belongs to exactly one category)
- General question
- Technical question
- Refund request

## Roles

- **Admin** — the system is deployed with an admin account. The admin can create additional agent accounts.
- **Agent** — handles tickets, including those forwarded as too complex.

## Features
- recieve support emails and create tickets
- auto-generate human-friendly responses using a knowledge base
- ticket list with filtering and sorting
- ticket detail view
- ai-powered ticket classification
- ai summaries
- ai-suggested replies
- user management (admin only)
- dashboard to view and manage all tickets
