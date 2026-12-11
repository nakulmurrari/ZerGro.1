def calculate_metrics(sim):

    total_supply = (
        sim.initial_inventory
        + sim.total_received
    )

    # Waste rate
    waste_rate = (
        sim.total_waste / total_supply * 100
        if total_supply > 0 else 0
    )

    # Availability rate
    availability_rate = (
        sim.total_sales / sim.total_demand * 100
        if sim.total_demand > 0 else 0
    )

    # Stockout rate
    stockout_rate = (
        sim.total_stockouts / sim.total_demand * 100
        if sim.total_demand > 0 else 0
    )

    # Calculate cost of donated products
    donation_cost = 0.0

    for action in sim.action_logs:

        if action["action"] == "donation":

            sku_id = action["sku_id"]

            cost_price = float(
                sim.products.loc[
                    sim.products["sku_id"] == sku_id,
                    "cost_price"
                ].iloc[0]
            )

            donation_cost += (
                action["quantity"] * cost_price
            )

    # Gross margin
    gross_margin = (
        sim.total_revenue
        - sim.total_product_cost
    )

    # Net contribution after inventory losses
    net_contribution = (
        gross_margin
        - sim.total_waste_cost
        - sim.transport_cost
        - donation_cost
    )

    # Net contribution percentage
    margin_percentage = (
        net_contribution / sim.total_revenue * 100
        if sim.total_revenue > 0 else 0
    )

    metrics = {
        "simulation_days": sim.day,
        "initial_inventory": sim.initial_inventory,
        "total_received": sim.total_received,
        "total_demand": sim.total_demand,
        "total_sales": sim.total_sales,
        "total_waste": sim.total_waste,
        "total_stockouts": sim.total_stockouts,
        "total_donated": sim.donated_units,
        "closing_inventory": sim.get_total_inventory(),
        "waste_rate": round(waste_rate, 2),
        "availability_rate": round(availability_rate, 2),
        "stockout_rate": round(stockout_rate, 2),
        "total_revenue": round(sim.total_revenue, 2),
        "gross_margin": round(gross_margin, 2),
        "waste_cost": round(sim.total_waste_cost, 2),
        "transport_cost": round(sim.transport_cost, 2),
        "donation_cost": round(donation_cost, 2),
        "net_contribution": round(net_contribution, 2),
        "margin_percentage": round(margin_percentage, 2)
    }

    return metrics